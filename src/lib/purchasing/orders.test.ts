import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";
import type { PurchaseOrderStatus } from "@/generated/prisma/enums";

import {
  assertTransition,
  calculateOrderTotals,
  canTransition,
  isCancellable,
  isEditable,
  isReceivable,
  outstandingOf,
  planReceipt,
  PurchasingError,
  statusAfterReceipt,
} from "./orders";

/**
 * Purchasing tests.
 *
 * Two things carry real money and stock risk and are covered hardest: the
 * totals the server computes instead of trusting the browser, and the
 * over-receipt check that stops a delivery inflating the ledger.
 */

function expectError(fn: () => unknown, code: string, field?: string): void {
  let thrown: unknown;

  try {
    fn();
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toBeInstanceOf(PurchasingError);
  expect((thrown as PurchasingError).code).toBe(code);

  if (field !== undefined) {
    expect((thrown as PurchasingError).field).toBe(field);
  }
}

function item(id: string, quantity: string, received = "0") {
  return {
    id,
    quantity: new Prisma.Decimal(quantity),
    receivedQuantity: new Prisma.Decimal(received),
  };
}

const ALL_STATUSES: PurchaseOrderStatus[] = [
  "DRAFT",
  "ORDERED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
];

describe("calculateOrderTotals", () => {
  it("prices a single line", () => {
    const totals = calculateOrderTotals([
      { materialId: "a", quantity: "1000", unitCost: "20" },
    ]);

    // PROJECT_SPEC.md §46: 1,000 sq.ft. at ₱20 = ₱20,000.
    expect(totals.subtotal.toFixed(2)).toBe("20000.00");
    expect(totals.total.toFixed(2)).toBe("20000.00");
    expect(totals.lines[0]?.lineTotal.toFixed(2)).toBe("20000.00");
  });

  it("sums the rounded lines, so the printed lines add up to the printed subtotal", () => {
    // Each line is 0.005 before rounding; rounding each gives 0.01 + 0.01.
    // Summing first would give 0.01 — a subtotal that does not match the lines.
    const totals = calculateOrderTotals([
      { materialId: "a", quantity: "1", unitCost: "0.005" },
      { materialId: "b", quantity: "1", unitCost: "0.005" },
    ]);

    expect(totals.lines[0]?.lineTotal.toFixed(2)).toBe("0.01");
    expect(totals.lines[1]?.lineTotal.toFixed(2)).toBe("0.01");
    expect(totals.subtotal.toFixed(2)).toBe("0.02");
  });

  it("handles fractional quantities exactly", () => {
    const totals = calculateOrderTotals([
      { materialId: "a", quantity: "12.5", unitCost: "18.40" },
    ]);

    expect(totals.subtotal.toFixed(2)).toBe("230.00");
  });

  it("reports no tax, because a non-VAT buyer cannot claim input VAT", () => {
    const totals = calculateOrderTotals([
      { materialId: "a", quantity: "10", unitCost: "100" },
    ]);

    expect(totals.taxTotal.toFixed(2)).toBe("0.00");
    expect(totals.total.toFixed(2)).toBe(totals.subtotal.toFixed(2));
  });

  it("allows a zero unit cost (a free sample still enters stock)", () => {
    const totals = calculateOrderTotals([
      { materialId: "a", quantity: "5", unitCost: "0" },
    ]);

    expect(totals.total.toFixed(2)).toBe("0.00");
  });

  it("rejects an order with no lines", () => {
    expectError(() => calculateOrderTotals([]), "NO_ITEMS", "items");
  });

  it("rejects a zero or negative quantity", () => {
    expectError(
      () => calculateOrderTotals([{ materialId: "a", quantity: "0", unitCost: "1" }]),
      "INVALID_QUANTITY",
    );
    expectError(
      () => calculateOrderTotals([{ materialId: "a", quantity: "-3", unitCost: "1" }]),
      "INVALID_QUANTITY",
    );
  });

  it("rejects a negative unit cost", () => {
    expectError(
      () => calculateOrderTotals([{ materialId: "a", quantity: "1", unitCost: "-1" }]),
      "INVALID_COST",
    );
  });

  it("rejects an unparseable amount rather than treating it as zero", () => {
    expectError(
      () =>
        calculateOrderTotals([
          { materialId: "a", quantity: "abc", unitCost: "1" },
        ]),
      "INVALID_QUANTITY",
    );
  });

  it("rejects the same material twice", () => {
    expectError(
      () =>
        calculateOrderTotals([
          { materialId: "a", quantity: "1", unitCost: "1" },
          { materialId: "a", quantity: "2", unitCost: "1" },
        ]),
      "DUPLICATE_MATERIAL",
      "items",
    );
  });
});

describe("status transitions", () => {
  it("allows the documented path", () => {
    expect(canTransition("DRAFT", "ORDERED")).toBe(true);
    expect(canTransition("ORDERED", "PARTIALLY_RECEIVED")).toBe(true);
    expect(canTransition("ORDERED", "RECEIVED")).toBe(true);
    expect(canTransition("PARTIALLY_RECEIVED", "RECEIVED")).toBe(true);
  });

  it("treats RECEIVED and CANCELLED as terminal", () => {
    for (const to of ALL_STATUSES) {
      expect(canTransition("RECEIVED", to)).toBe(false);
      expect(canTransition("CANCELLED", to)).toBe(false);
    }
  });

  it("refuses to send an order straight from draft to received", () => {
    expect(canTransition("DRAFT", "RECEIVED")).toBe(false);
    expect(canTransition("DRAFT", "PARTIALLY_RECEIVED")).toBe(false);
  });

  it("refuses to walk a receipt backwards", () => {
    expect(canTransition("PARTIALLY_RECEIVED", "ORDERED")).toBe(false);
    expect(canTransition("ORDERED", "DRAFT")).toBe(false);
  });

  it("never allows a status to transition to itself", () => {
    for (const status of ALL_STATUSES) {
      expect(canTransition(status, status)).toBe(false);
    }
  });

  it("throws with both statuses named", () => {
    expectError(
      () => {
        assertTransition("RECEIVED", "DRAFT");
      },
      "INVALID_TRANSITION",
    );
  });

  it("only allows editing a draft", () => {
    expect(isEditable("DRAFT")).toBe(true);

    for (const status of ALL_STATUSES.filter((value) => value !== "DRAFT")) {
      expect(isEditable(status)).toBe(false);
    }
  });

  it("only receives against an order that was actually placed", () => {
    expect(isReceivable("ORDERED")).toBe(true);
    expect(isReceivable("PARTIALLY_RECEIVED")).toBe(true);
    expect(isReceivable("DRAFT")).toBe(false);
    expect(isReceivable("RECEIVED")).toBe(false);
    expect(isReceivable("CANCELLED")).toBe(false);
  });

  it("can cancel anything not already finished", () => {
    expect(isCancellable("DRAFT")).toBe(true);
    expect(isCancellable("ORDERED")).toBe(true);
    expect(isCancellable("PARTIALLY_RECEIVED")).toBe(true);
    expect(isCancellable("RECEIVED")).toBe(false);
    expect(isCancellable("CANCELLED")).toBe(false);
  });
});

describe("planReceipt", () => {
  it("plans a full delivery", () => {
    const items = [item("i1", "100"), item("i2", "50")];

    const planned = planReceipt(items, [
      { itemId: "i1", quantity: "100" },
      { itemId: "i2", quantity: "50" },
    ]);

    expect(planned).toHaveLength(2);
    expect(planned[0]?.receivedTotal.toFixed(2)).toBe("100.00");
  });

  it("plans a partial delivery and carries the running total", () => {
    const items = [item("i1", "100", "30")];

    const planned = planReceipt(items, [{ itemId: "i1", quantity: "20" }]);

    expect(planned[0]?.quantity.toFixed(2)).toBe("20.00");
    expect(planned[0]?.receivedTotal.toFixed(2)).toBe("50.00");
  });

  it("skips blank and zero lines, because most deliveries fill only some", () => {
    const items = [item("i1", "100"), item("i2", "50")];

    const planned = planReceipt(items, [
      { itemId: "i1", quantity: "10" },
      { itemId: "i2", quantity: "0" },
    ]);

    expect(planned).toHaveLength(1);
    expect(planned[0]?.itemId).toBe("i1");
  });

  it("refuses a receipt that is entirely blank", () => {
    expectError(
      () => planReceipt([item("i1", "100")], [{ itemId: "i1", quantity: "0" }]),
      "NOTHING_RECEIVED",
      "items",
    );
  });

  it("refuses more than was ordered", () => {
    expectError(
      () =>
        planReceipt([item("i1", "100")], [{ itemId: "i1", quantity: "101" }]),
      "OVER_RECEIPT",
      "i1",
    );
  });

  it("refuses more than is outstanding on a partly filled line", () => {
    expectError(
      () =>
        planReceipt([item("i1", "100", "90")], [{ itemId: "i1", quantity: "11" }]),
      "OVER_RECEIPT",
      "i1",
    );
  });

  it("allows exactly the outstanding quantity", () => {
    const planned = planReceipt(
      [item("i1", "100", "90")],
      [{ itemId: "i1", quantity: "10" }],
    );

    expect(planned[0]?.receivedTotal.toFixed(2)).toBe("100.00");
  });

  it("refuses a negative quantity rather than treating it as a return", () => {
    expectError(
      () => planReceipt([item("i1", "100")], [{ itemId: "i1", quantity: "-5" }]),
      "INVALID_QUANTITY",
      "i1",
    );
  });

  it("refuses a line that is not on the order", () => {
    expectError(
      () =>
        planReceipt([item("i1", "100")], [{ itemId: "other", quantity: "1" }]),
      "OVER_RECEIPT",
      "other",
    );
  });
});

describe("statusAfterReceipt", () => {
  it("is RECEIVED once every line is filled", () => {
    expect(
      statusAfterReceipt([item("i1", "100", "100"), item("i2", "50", "50")]),
    ).toBe("RECEIVED");
  });

  it("is PARTIALLY_RECEIVED while anything is outstanding", () => {
    expect(
      statusAfterReceipt([item("i1", "100", "100"), item("i2", "50", "49")]),
    ).toBe("PARTIALLY_RECEIVED");
  });
});

describe("outstandingOf", () => {
  it("reports what is still to arrive", () => {
    expect(outstandingOf(item("i1", "100", "40")).toFixed(2)).toBe("60.00");
  });

  it("never reports a negative outstanding quantity", () => {
    expect(outstandingOf(item("i1", "100", "120")).toFixed(2)).toBe("0.00");
  });
});
