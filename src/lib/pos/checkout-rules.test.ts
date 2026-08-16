import { describe, expect, it } from "vitest";

import { PaymentMethod } from "@/generated/prisma/enums";
import { PAYMENT_METHODS } from "@/validations/pos";

import {
  changeDue,
  PosError,
  requiresReference,
  settle,
} from "./checkout-rules";

/**
 * POS tests (CLAUDE.md — "Testing / POS": authoritative server totals, payment,
 * partial payment).
 *
 * What is under test is the money: how much was applied to the sale, what is
 * left owing, and what the shop must refuse to record.
 */

function expectError(fn: () => unknown, code: string, field?: string): void {
  let thrown: unknown;

  try {
    fn();
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toBeInstanceOf(PosError);
  expect((thrown as PosError).code).toBe(code);

  if (field !== undefined) {
    expect((thrown as PosError).field).toBe(field);
  }
}

describe("settle", () => {
  it("settles a sale paid in full", () => {
    const result = settle("1800.00", [{ method: "CASH", amount: "1800.00" }]);

    expect(result.paid.toFixed(2)).toBe("1800.00");
    expect(result.balance.toFixed(2)).toBe("0.00");
    expect(result.settled).toBe(true);
    expect(result.status).toBe("PAID");
  });

  it("records a deposit as a deposit, not as a paid order", () => {
    // The shop floor needs to know which it is looking at before starting work.
    const result = settle("1800.00", [{ method: "CASH", amount: "500.00" }]);

    expect(result.paid.toFixed(2)).toBe("500.00");
    expect(result.balance.toFixed(2)).toBe("1300.00");
    expect(result.settled).toBe(false);
    expect(result.status).toBe("DEPOSIT_PAID");
  });

  it("adds up a split payment exactly", () => {
    const result = settle("1800.00", [
      { method: "CASH", amount: "800.00" },
      { method: "GCASH", amount: "1000.00", referenceNumber: "GC-12345" },
    ]);

    expect(result.tenders).toHaveLength(2);
    expect(result.paid.toFixed(2)).toBe("1800.00");
    expect(result.settled).toBe(true);
  });

  it("does not lose centavos across many tenders", () => {
    const result = settle("100.00", [
      { method: "CASH", amount: "33.33" },
      { method: "CASH", amount: "33.33" },
      { method: "CASH", amount: "33.34" },
    ]);

    expect(result.paid.toFixed(2)).toBe("100.00");
    expect(result.balance.toFixed(2)).toBe("0.00");
  });

  it("refuses overpayment rather than absorbing it", () => {
    // ₱2,000 against an ₱1,800 sale is either a mistype or cash tendered.
    // Recording it would book ₱200 of revenue the shop never earned.
    expectError(
      () => settle("1800.00", [{ method: "CASH", amount: "2000.00" }]),
      "OVERPAYMENT",
      "amount",
    );
  });

  it("names the excess when it refuses", () => {
    let message = "";

    try {
      settle("1800.00", [{ method: "CASH", amount: "2000.00" }]);
    } catch (error) {
      message = (error as PosError).message;
    }

    expect(message).toContain("200.00");
    expect(message).toContain("change is not a payment");
  });

  it("refuses a sale with no payment at all", () => {
    expectError(() => settle("1800.00", []), "NO_PAYMENT", "payments");
  });

  it("refuses a zero or negative payment", () => {
    expectError(
      () => settle("1800.00", [{ method: "CASH", amount: "0" }]),
      "INVALID_AMOUNT",
      "amount",
    );
    expectError(
      () => settle("1800.00", [{ method: "CASH", amount: "-100" }]),
      "INVALID_AMOUNT",
      "amount",
    );
  });

  it("refuses an unparseable amount rather than treating it as zero", () => {
    expectError(
      () => settle("1800.00", [{ method: "CASH", amount: "abc" }]),
      "INVALID_AMOUNT",
    );
  });

  it("requires a reference for money that lands somewhere else", () => {
    for (const method of [
      "GCASH",
      "MAYA",
      "BANK_TRANSFER",
      "CARD",
    ] as const) {
      expectError(
        () => settle("100.00", [{ method, amount: "100.00" }]),
        "REFERENCE_REQUIRED",
        "referenceNumber",
      );
    }
  });

  it("treats a blank reference as no reference", () => {
    expectError(
      () =>
        settle("100.00", [
          { method: "GCASH", amount: "100.00", referenceNumber: "   " },
        ]),
      "REFERENCE_REQUIRED",
    );
  });

  it("does not require a reference for cash", () => {
    // Cash is in the drawer and is its own evidence.
    expect(() => settle("100.00", [{ method: "CASH", amount: "100.00" }])).not.toThrow();
    expect(requiresReference("CASH")).toBe(false);
    expect(requiresReference("OTHER")).toBe(false);
  });

  it("allows a zero-value sale with no payment", () => {
    // A free reprint or a goodwill replacement still has to produce a document,
    // and there is no money to record against it.
    const result = settle("0.00", []);

    expect(result.paid.toFixed(2)).toBe("0.00");
    expect(result.settled).toBe(true);
    expect(result.status).toBe("PAID");
  });

  it("still refuses money against a zero-value sale", () => {
    expectError(
      () => settle("0.00", [{ method: "CASH", amount: "0.01" }]),
      "OVERPAYMENT",
    );
  });
});

describe("changeDue", () => {
  it("is what is handed over less what is applied", () => {
    expect(changeDue("2000", "1800").toFixed(2)).toBe("200.00");
  });

  it("is zero when nothing is owed back", () => {
    expect(changeDue("1800", "1800").toFixed(2)).toBe("0.00");
  });

  it("never goes negative", () => {
    // Handing over less than the amount applied is a counting error, not a
    // debt the till owes the customer.
    expect(changeDue("500", "1800").toFixed(2)).toBe("0.00");
  });

  it("treats unparseable input as zero rather than throwing", () => {
    expect(changeDue("", "1800").toFixed(2)).toBe("0.00");
  });
});

describe("payment methods", () => {
  it("keeps the validation enum in step with the schema enum", () => {
    expect([...PAYMENT_METHODS].sort()).toEqual(
      Object.values(PaymentMethod).sort(),
    );
  });

  it("classifies every method as needing a reference or not", () => {
    for (const method of Object.values(PaymentMethod)) {
      expect(typeof requiresReference(method)).toBe("boolean");
    }

    // Marketplace money also arrives elsewhere and has to be reconcilable.
    expect(requiresReference("SHOPEE")).toBe(true);
    expect(requiresReference("TIKTOK_SHOP")).toBe(true);
  });
});
