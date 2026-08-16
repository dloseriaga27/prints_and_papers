import { describe, expect, it } from "vitest";

import { ExpenseCategory } from "@/generated/prisma/enums";
import { EXPENSE_CATEGORIES } from "@/validations/finance";

import {
  balanceOf,
  checkPayment,
  checkRefund,
  FinanceError,
  statusAfterPayment,
  statusAfterRefund,
} from "./settlement";

/**
 * Finance tests.
 *
 * These decide how much money a customer owes and how much may be given back,
 * so the refusals are tested at least as hard as the happy paths.
 */

function expectError(fn: () => unknown, code: string, field?: string): void {
  let thrown: unknown;

  try {
    fn();
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toBeInstanceOf(FinanceError);
  expect((thrown as FinanceError).code).toBe(code);

  if (field !== undefined) {
    expect((thrown as FinanceError).field).toBe(field);
  }
}

describe("balanceOf", () => {
  it("owes the whole total when nothing has been paid", () => {
    const balance = balanceOf("1800.00", []);

    expect(balance.paid.toFixed(2)).toBe("0.00");
    expect(balance.outstanding.toFixed(2)).toBe("1800.00");
    expect(balance.settled).toBe(false);
  });

  it("sums several payments", () => {
    const balance = balanceOf("1800.00", [
      { amount: "500.00" },
      { amount: "300.00" },
    ]);

    expect(balance.paid.toFixed(2)).toBe("800.00");
    expect(balance.outstanding.toFixed(2)).toBe("1000.00");
  });

  it("is settled when the total has been paid", () => {
    const balance = balanceOf("1800.00", [{ amount: "1800.00" }]);

    expect(balance.outstanding.toFixed(2)).toBe("0.00");
    expect(balance.settled).toBe(true);
  });

  it("does not lose centavos across many payments", () => {
    const balance = balanceOf("100.00", [
      { amount: "33.33" },
      { amount: "33.33" },
      { amount: "33.34" },
    ]);

    expect(balance.paid.toFixed(2)).toBe("100.00");
    expect(balance.settled).toBe(true);
  });

  it("puts a refund back on the customer's side of the ledger", () => {
    // The sale still stands for its total; money has gone back, so it is owed
    // again. Cancelling the sale would be a void, not a refund.
    const balance = balanceOf(
      "1800.00",
      [{ amount: "1800.00" }],
      [{ amount: "500.00" }],
    );

    expect(balance.paid.toFixed(2)).toBe("1800.00");
    expect(balance.refunded.toFixed(2)).toBe("500.00");
    expect(balance.netReceived.toFixed(2)).toBe("1300.00");
    expect(balance.outstanding.toFixed(2)).toBe("500.00");
    expect(balance.settled).toBe(false);
  });

  it("never reports a negative outstanding figure", () => {
    const balance = balanceOf("100.00", [{ amount: "150.00" }]);

    expect(balance.outstanding.toFixed(2)).toBe("0.00");
    expect(balance.settled).toBe(true);
  });
});

describe("checkPayment", () => {
  const owing = balanceOf("1800.00", [{ amount: "500.00" }]);

  it("accepts a payment up to what is outstanding", () => {
    expect(
      checkPayment(owing, { method: "CASH", amount: "1300.00" }).toFixed(2),
    ).toBe("1300.00");
  });

  it("accepts a partial payment", () => {
    expect(
      checkPayment(owing, { method: "CASH", amount: "200.00" }).toFixed(2),
    ).toBe("200.00");
  });

  it("refuses more than is outstanding", () => {
    expectError(
      () => checkPayment(owing, { method: "CASH", amount: "1400.00" }),
      "OVERPAYMENT",
      "amount",
    );
  });

  it("names the excess when it refuses", () => {
    let message = "";

    try {
      checkPayment(owing, { method: "CASH", amount: "1400.00" });
    } catch (error) {
      message = (error as FinanceError).message;
    }

    expect(message).toContain("100.00");
    expect(message).toContain("change is not a payment");
  });

  it("refuses anything against a settled order", () => {
    expectError(
      () =>
        checkPayment(balanceOf("100.00", [{ amount: "100.00" }]), {
          method: "CASH",
          amount: "1.00",
        }),
      "NOTHING_OWED",
      "amount",
    );
  });

  it("refuses zero and negative amounts", () => {
    expectError(
      () => checkPayment(owing, { method: "CASH", amount: "0" }),
      "INVALID_AMOUNT",
      "amount",
    );
    expectError(
      () => checkPayment(owing, { method: "CASH", amount: "-50" }),
      "INVALID_AMOUNT",
      "amount",
    );
  });

  it("requires a reference for money that lands elsewhere", () => {
    expectError(
      () => checkPayment(owing, { method: "GCASH", amount: "100.00" }),
      "REFERENCE_REQUIRED",
      "referenceNumber",
    );

    expect(() =>
      checkPayment(owing, {
        method: "GCASH",
        amount: "100.00",
        referenceNumber: "GC-1",
      }),
    ).not.toThrow();
  });

  it("does not require one for cash", () => {
    expect(() =>
      checkPayment(owing, { method: "CASH", amount: "100.00" }),
    ).not.toThrow();
  });
});

describe("checkRefund", () => {
  const received = balanceOf("1800.00", [{ amount: "1800.00" }]);

  it("gives back up to what was received", () => {
    expect(
      checkRefund(received, {
        method: "CASH",
        amount: "1800.00",
        reason: "Job cancelled",
      }).toFixed(2),
    ).toBe("1800.00");
  });

  it("allows a partial refund", () => {
    expect(
      checkRefund(received, {
        method: "CASH",
        amount: "300.00",
        reason: "One item was wrong",
      }).toFixed(2),
    ).toBe("300.00");
  });

  it("refuses more than was received", () => {
    // Refunding beyond what came in is not a refund, it is a payment to the
    // customer, and this system has no such concept.
    expectError(
      () =>
        checkRefund(received, {
          method: "CASH",
          amount: "1800.01",
          reason: "Job cancelled",
        }),
      "OVER_REFUND",
      "amount",
    );
  });

  it("counts refunds already given against the ceiling", () => {
    const partly = balanceOf(
      "1800.00",
      [{ amount: "1800.00" }],
      [{ amount: "1500.00" }],
    );

    expect(
      checkRefund(partly, {
        method: "CASH",
        amount: "300.00",
        reason: "The rest",
      }).toFixed(2),
    ).toBe("300.00");

    expectError(
      () =>
        checkRefund(partly, {
          method: "CASH",
          amount: "300.01",
          reason: "Too much",
        }),
      "OVER_REFUND",
    );
  });

  it("refuses when nothing was ever received", () => {
    expectError(
      () =>
        checkRefund(balanceOf("1800.00", []), {
          method: "CASH",
          amount: "100.00",
          reason: "Nothing to give back",
        }),
      "NOTHING_TO_REFUND",
      "amount",
    );
  });

  it("refuses against a voided document", () => {
    // Voiding already reversed its payments; refunding as well would take the
    // money out twice.
    expectError(
      () =>
        checkRefund(
          received,
          { method: "CASH", amount: "100.00", reason: "Already voided" },
          true,
        ),
      "DOCUMENT_VOIDED",
    );
  });

  it("requires a reason", () => {
    expectError(
      () => checkRefund(received, { method: "CASH", amount: "100.00", reason: "" }),
      "REASON_REQUIRED",
      "reason",
    );
    expectError(
      () =>
        checkRefund(received, { method: "CASH", amount: "100.00", reason: "   " }),
      "REASON_REQUIRED",
      "reason",
    );
  });

  it("requires a reference for money that lands elsewhere", () => {
    expectError(
      () =>
        checkRefund(received, {
          method: "GCASH",
          amount: "100.00",
          reason: "Wrong item",
        }),
      "REFERENCE_REQUIRED",
      "referenceNumber",
    );
  });
});

describe("statusAfterPayment", () => {
  it("settles an order awaiting payment", () => {
    expect(statusAfterPayment("PENDING_PAYMENT", true)).toBe("PAID");
    expect(statusAfterPayment("QUOTE", true)).toBe("PAID");
  });

  it("marks a part payment as a deposit", () => {
    expect(statusAfterPayment("PENDING_PAYMENT", false)).toBe("DEPOSIT_PAID");
    expect(statusAfterPayment("QUOTE", false)).toBe("DEPOSIT_PAID");
  });

  it("does nothing when the status already says it", () => {
    expect(statusAfterPayment("DEPOSIT_PAID", false)).toBeNull();
  });

  it("promotes a deposit to paid", () => {
    expect(statusAfterPayment("DEPOSIT_PAID", true)).toBe("PAID");
  });

  it("leaves a job in production exactly where it is", () => {
    // Money and production are different axes. Moving a printing job to PAID
    // would throw away its place in the queue and tell the printer it had gone
    // backwards.
    for (const status of [
      "FOR_DESIGN",
      "DESIGN_APPROVED",
      "FOR_PRINTING",
      "PRINTING",
      "QUALITY_CHECK",
      "READY_FOR_PICKUP",
      "ON_HOLD",
    ] as const) {
      expect(statusAfterPayment(status, true)).toBeNull();
    }
  });

  it("leaves a finished order alone", () => {
    expect(statusAfterPayment("COMPLETED", true)).toBeNull();
    expect(statusAfterPayment("CANCELLED", true)).toBeNull();
    expect(statusAfterPayment("REFUNDED", true)).toBeNull();
  });
});

describe("statusAfterRefund", () => {
  const fully = balanceOf("1800.00", [{ amount: "1800.00" }], [{ amount: "1800.00" }]);
  const partly = balanceOf("1800.00", [{ amount: "1800.00" }], [{ amount: "500.00" }]);

  it("marks an order refunded once everything is back", () => {
    expect(statusAfterRefund("PAID", fully)).toBe("REFUNDED");
    expect(statusAfterRefund("COMPLETED", fully)).toBe("REFUNDED");
  });

  it("leaves the order alone on a partial refund", () => {
    // Some of the work was still paid for; the refund record says what went
    // back.
    expect(statusAfterRefund("PAID", partly)).toBeNull();
    expect(statusAfterRefund("COMPLETED", partly)).toBeNull();
  });

  it("does not reach into a job still in production", () => {
    expect(statusAfterRefund("PRINTING", fully)).toBeNull();
    expect(statusAfterRefund("READY_FOR_PICKUP", fully)).toBeNull();
  });
});

describe("expense categories", () => {
  it("keeps the validation enum in step with the schema enum", () => {
    expect([...EXPENSE_CATEGORIES].sort()).toEqual(
      Object.values(ExpenseCategory).sort(),
    );
  });
});
