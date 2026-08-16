import { describe, expect, it } from "vitest";

import { OrderStatus } from "@/generated/prisma/enums";
import { ORDER_STATUSES } from "@/validations/order";

import {
  assertTransition,
  canTransition,
  isEditable,
  isInProduction,
  isOpen,
  isTerminal,
  nextStatuses,
  ORDER_STATUS_LABELS,
  OrderError,
  PRODUCTION_STATUSES,
  requiresReason,
  resumeTarget,
  TERMINAL_STATUSES,
} from "./status";

/**
 * Order lifecycle tests (CLAUDE.md — "Testing / Orders": valid transitions,
 * invalid transitions, cancellation).
 *
 * The status machine is the only thing standing between a shop floor and a
 * history that says a job was printed before it was designed, so the illegal
 * moves are tested at least as hard as the legal ones.
 */

const ALL = Object.values(OrderStatus);

function expectError(fn: () => unknown, code: string, field?: string): void {
  let thrown: unknown;

  try {
    fn();
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toBeInstanceOf(OrderError);
  expect((thrown as OrderError).code).toBe(code);

  if (field !== undefined) {
    expect((thrown as OrderError).field).toBe(field);
  }
}

describe("the happy path through the shop", () => {
  it("walks quote → payment → design → print → pickup → complete", () => {
    const path: OrderStatus[] = [
      "QUOTE",
      "PENDING_PAYMENT",
      "PAID",
      "FOR_DESIGN",
      "DESIGN_APPROVED",
      "FOR_PRINTING",
      "PRINTING",
      "QUALITY_CHECK",
      "READY_FOR_PICKUP",
      "COMPLETED",
    ];

    for (let index = 0; index < path.length - 1; index += 1) {
      const from = path[index] as OrderStatus;
      const to = path[index + 1] as OrderStatus;

      expect(canTransition(from, to)).toBe(true);
    }
  });

  it("allows a deposit before full payment", () => {
    expect(canTransition("PENDING_PAYMENT", "DEPOSIT_PAID")).toBe(true);
    expect(canTransition("DEPOSIT_PAID", "PAID")).toBe(true);
    // A deposit is enough to start work.
    expect(canTransition("DEPOSIT_PAID", "FOR_DESIGN")).toBe(true);
  });

  it("allows print-ready work to skip design", () => {
    expect(canTransition("PAID", "FOR_PRINTING")).toBe(true);
  });

  it("allows a failed quality check to go back for reprinting", () => {
    // Without this the shop works around the system, and then the system is
    // no longer a record of what happened.
    expect(canTransition("QUALITY_CHECK", "PRINTING")).toBe(true);
  });

  it("allows an approved design to go back for changes", () => {
    expect(canTransition("DESIGN_APPROVED", "FOR_DESIGN")).toBe(true);
  });
});

describe("illegal moves", () => {
  it("never lets a status transition to itself", () => {
    for (const status of ALL) {
      expect(canTransition(status, status)).toBe(false);
    }
  });

  it("refuses to print something that was never paid for or designed", () => {
    expect(canTransition("QUOTE", "PRINTING")).toBe(false);
    expect(canTransition("QUOTE", "READY_FOR_PICKUP")).toBe(false);
    expect(canTransition("PENDING_PAYMENT", "FOR_PRINTING")).toBe(false);
  });

  it("refuses to walk production backwards", () => {
    expect(canTransition("PRINTING", "FOR_DESIGN")).toBe(false);
    expect(canTransition("READY_FOR_PICKUP", "PRINTING")).toBe(false);
    expect(canTransition("COMPLETED", "READY_FOR_PICKUP")).toBe(false);
  });

  it("refuses to un-pay an order", () => {
    expect(canTransition("PAID", "PENDING_PAYMENT")).toBe(false);
    expect(canTransition("DEPOSIT_PAID", "PENDING_PAYMENT")).toBe(false);
  });

  it("treats cancelled and refunded as final", () => {
    for (const to of ALL) {
      expect(canTransition("CANCELLED", to)).toBe(false);
      expect(canTransition("REFUNDED", to)).toBe(false);
    }
  });

  it("allows a completed order only to be refunded", () => {
    expect(nextStatuses("COMPLETED")).toEqual(["REFUNDED"]);
  });

  it("names both statuses when it refuses", () => {
    let message = "";

    try {
      assertTransition("PRINTING", "QUOTE");
    } catch (error) {
      message = (error as OrderError).message;
    }

    expect(message).toContain("Printing");
    expect(message).toContain("Quote");
  });

  it("says a terminal order is final rather than 'invalid transition'", () => {
    expectError(() => {
      assertTransition("CANCELLED", "PAID");
    }, "TERMINAL_STATUS");
  });
});

describe("holds", () => {
  it("can be reached from every live status", () => {
    for (const status of ALL.filter(
      (value) =>
        value !== "ON_HOLD" && value !== "COMPLETED" && !isTerminal(value),
    )) {
      expect(canTransition(status, "ON_HOLD")).toBe(true);
    }
  });

  it("returns the order to where it was held from", () => {
    const history = [
      { fromStatus: null, toStatus: "QUOTE" as OrderStatus },
      { fromStatus: "QUOTE" as OrderStatus, toStatus: "PAID" as OrderStatus },
      {
        fromStatus: "PAID" as OrderStatus,
        toStatus: "PRINTING" as OrderStatus,
      },
      {
        fromStatus: "PRINTING" as OrderStatus,
        toStatus: "ON_HOLD" as OrderStatus,
      },
    ];

    expect(resumeTarget("ON_HOLD", history)).toBe("PRINTING");
  });

  it("uses the most recent hold, not the first", () => {
    const history = [
      {
        fromStatus: "FOR_DESIGN" as OrderStatus,
        toStatus: "ON_HOLD" as OrderStatus,
      },
      {
        fromStatus: "ON_HOLD" as OrderStatus,
        toStatus: "FOR_DESIGN" as OrderStatus,
      },
      {
        fromStatus: "QUALITY_CHECK" as OrderStatus,
        toStatus: "ON_HOLD" as OrderStatus,
      },
    ];

    expect(resumeTarget("ON_HOLD", history)).toBe("QUALITY_CHECK");
  });

  it("refuses to resume an order that is not on hold", () => {
    expectError(() => resumeTarget("PRINTING", []), "NOT_ON_HOLD");
  });

  it("refuses to guess when the history does not say", () => {
    expectError(() => resumeTarget("ON_HOLD", []), "NO_HOLD_ORIGIN");
  });

  it("can still be cancelled while on hold", () => {
    expect(canTransition("ON_HOLD", "CANCELLED")).toBe(true);
  });
});

describe("reasons", () => {
  it("requires one for cancellation, holds and refunds", () => {
    expect(requiresReason("CANCELLED")).toBe(true);
    expect(requiresReason("ON_HOLD")).toBe(true);
    expect(requiresReason("REFUNDED")).toBe(true);
  });

  it("does not require one for ordinary production moves", () => {
    for (const status of PRODUCTION_STATUSES) {
      expect(requiresReason(status)).toBe(false);
    }
  });

  it("refuses a cancellation with no reason", () => {
    expectError(
      () => {
        assertTransition("PAID", "CANCELLED");
      },
      "REASON_REQUIRED",
      "reason",
    );
    expectError(
      () => {
        assertTransition("PAID", "CANCELLED", "   ");
      },
      "REASON_REQUIRED",
      "reason",
    );
  });

  it("accepts a cancellation with one", () => {
    expect(() => {
      assertTransition("PAID", "CANCELLED", "Customer changed their mind");
    }).not.toThrow();
  });
});

describe("classification", () => {
  it("treats only completed, cancelled and refunded as closed", () => {
    for (const status of ALL) {
      const closed =
        status === "COMPLETED" ||
        status === "CANCELLED" ||
        status === "REFUNDED";

      expect(isOpen(status)).toBe(!closed);
    }
  });

  it("lists terminal statuses exactly", () => {
    expect([...TERMINAL_STATUSES].sort()).toEqual(["CANCELLED", "REFUNDED"]);
  });

  it("puts the shop-floor statuses on the board and nothing else", () => {
    for (const status of ALL) {
      expect(isInProduction(status)).toBe(
        PRODUCTION_STATUSES.includes(status),
      );
    }

    // A quote nobody has accepted is not work in the shop.
    expect(isInProduction("QUOTE")).toBe(false);
    expect(isInProduction("PENDING_PAYMENT")).toBe(false);
    expect(isInProduction("COMPLETED")).toBe(false);
  });

  it("only allows editing before the order is paid or started", () => {
    expect(isEditable("QUOTE")).toBe(true);
    expect(isEditable("PENDING_PAYMENT")).toBe(true);

    for (const status of ALL.filter(
      (value) => value !== "QUOTE" && value !== "PENDING_PAYMENT",
    )) {
      expect(isEditable(status)).toBe(false);
    }
  });
});

describe("labels", () => {
  it("names every status", () => {
    for (const status of ALL) {
      expect(ORDER_STATUS_LABELS[status]).toBeTruthy();
    }
  });

  it("keeps the validation enum in step with the schema enum", () => {
    expect([...ORDER_STATUSES].sort()).toEqual([...ALL].sort());
  });
});
