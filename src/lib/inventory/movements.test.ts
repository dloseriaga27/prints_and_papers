import { describe, expect, it } from "vitest";

import {
  balanceOf,
  InventoryError,
  isOutward,
  movementDirection,
  needsReorder,
  requiresReason,
  reversalQuantity,
  signedQuantity,
} from "./movements";

/**
 * Inventory tests (CLAUDE.md — "Testing / Inventory": purchase, sale,
 * adjustment, insufficient stock, reversal).
 */

/** Asserts the call throws an `InventoryError` with the given code. */
function expectError(fn: () => unknown, code: string, field?: string): void {
  let thrown: unknown;

  try {
    fn();
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toBeInstanceOf(InventoryError);
  expect((thrown as InventoryError).code).toBe(code);

  if (field !== undefined) {
    expect((thrown as InventoryError).field).toBe(field);
  }
}

describe("direction is fixed by the movement type", () => {
  it("knows which way each type moves stock", () => {
    for (const type of [
      "INITIAL_STOCK",
      "PURCHASE",
      "RETURN",
      "TRANSFER_IN",
    ] as const) {
      expect(movementDirection(type), type).toBe("in");
    }

    for (const type of [
      "SALE",
      "PRODUCTION_USAGE",
      "DAMAGE",
      "WASTAGE",
      "TRANSFER_OUT",
    ] as const) {
      expect(movementDirection(type), type).toBe("out");
    }

    // A stocktake and a reversal can go either way.
    expect(movementDirection("ADJUSTMENT")).toBe("either");
    expect(movementDirection("REVERSAL")).toBe("either");
  });

  it("resolves the direction of an either-way type from the caller", () => {
    expect(isOutward("ADJUSTMENT", "out")).toBe(true);
    expect(isOutward("ADJUSTMENT", "in")).toBe(false);
    // A fixed type ignores whatever the caller claims.
    expect(isOutward("PURCHASE", "out")).toBe(false);
    expect(isOutward("SALE", "in")).toBe(true);
  });
});

describe("signedQuantity — purchases and receipts", () => {
  it("records a purchase as an increase", () => {
    const quantity = signedQuantity({ type: "PURCHASE", amount: "25" });

    expect(quantity.toFixed(2)).toBe("25.00");
  });

  it("takes the sign from the type, not from the caller", () => {
    // The caller supplies a positive amount; a negative one is simply invalid.
    expectError(
      () => signedQuantity({ type: "PURCHASE", amount: "-25" }),
      "INVALID_QUANTITY",
      "amount",
    );
  });

  it("rejects a zero or non-numeric amount", () => {
    expectError(
      () => signedQuantity({ type: "PURCHASE", amount: "0" }),
      "INVALID_QUANTITY",
    );
    expectError(
      () => signedQuantity({ type: "PURCHASE", amount: "abc" }),
      "INVALID_QUANTITY",
    );
  });

  it("rejects a negative unit cost", () => {
    expectError(
      () => signedQuantity({ type: "PURCHASE", amount: "5", unitCost: "-1" }),
      "INVALID_COST",
      "unitCost",
    );
  });
});

describe("signedQuantity — consumption", () => {
  it("records a sale as a decrease", () => {
    const quantity = signedQuantity({ type: "SALE", amount: "4" }, "10");

    expect(quantity.toFixed(2)).toBe("-4.00");
  });

  it("allows taking exactly the whole balance", () => {
    expect(
      signedQuantity({ type: "SALE", amount: "10" }, "10").toFixed(2),
    ).toBe("-10.00");
  });

  it("refuses to drive stock negative", () => {
    // Stock is a physical count. A system that lets it go below zero is one
    // nobody trusts.
    expectError(
      () => signedQuantity({ type: "SALE", amount: "11" }, "10"),
      "INSUFFICIENT_STOCK",
      "amount",
    );
  });

  it("treats an unknown balance as nothing on hand", () => {
    expectError(
      () => signedQuantity({ type: "PRODUCTION_USAGE", amount: "1" }),
      "INSUFFICIENT_STOCK",
    );
  });

  it("does not check stock for an inbound movement", () => {
    expect(
      signedQuantity({ type: "PURCHASE", amount: "500" }, "0").toFixed(2),
    ).toBe("500.00");
  });
});

describe("signedQuantity — reasons", () => {
  it("requires a reason for adjustment, damage and wastage", () => {
    for (const type of ["ADJUSTMENT", "DAMAGE", "WASTAGE"] as const) {
      expect(requiresReason(type), type).toBe(true);
    }

    expectError(
      () => signedQuantity({ type: "WASTAGE", amount: "2" }, "10"),
      "REASON_REQUIRED",
      "reason",
    );

    expectError(
      () => signedQuantity({ type: "DAMAGE", amount: "2", reason: "  " }, "10"),
      "REASON_REQUIRED",
    );
  });

  it("accepts those movements once a reason is given", () => {
    expect(
      signedQuantity(
        { type: "WASTAGE", amount: "2", reason: "Misprint" },
        "10",
      ).toFixed(2),
    ).toBe("-2.00");
  });

  it("does not demand a reason for an ordinary purchase or sale", () => {
    expect(requiresReason("PURCHASE")).toBe(false);
    expect(requiresReason("SALE")).toBe(false);
  });
});

describe("signedQuantity — adjustments", () => {
  it("goes either way, but the caller must say which", () => {
    expectError(
      () => signedQuantity({ type: "ADJUSTMENT", amount: "3", reason: "Count" }),
      "DIRECTION_NOT_ALLOWED",
      "direction",
    );

    expect(
      signedQuantity({
        type: "ADJUSTMENT",
        amount: "3",
        direction: "in",
        reason: "Found in storage",
      }).toFixed(2),
    ).toBe("3.00");

    expect(
      signedQuantity(
        {
          type: "ADJUSTMENT",
          amount: "3",
          direction: "out",
          reason: "Stocktake shortfall",
        },
        "10",
      ).toFixed(2),
    ).toBe("-3.00");
  });

  it("still cannot adjust below zero", () => {
    expectError(
      () =>
        signedQuantity(
          {
            type: "ADJUSTMENT",
            amount: "20",
            direction: "out",
            reason: "Stocktake",
          },
          "10",
        ),
      "INSUFFICIENT_STOCK",
    );
  });
});

describe("balanceOf", () => {
  it("sums the ledger exactly", () => {
    const balance = balanceOf([
      { quantity: "100" },
      { quantity: "-40" },
      { quantity: "-0.5" },
      { quantity: "12.25" },
    ]);

    expect(balance.toFixed(2)).toBe("71.75");
  });

  it("is zero for an empty ledger", () => {
    expect(balanceOf([]).toFixed(2)).toBe("0.00");
  });

  it("does not drift over many fractional movements", () => {
    const movements = Array.from({ length: 300 }, () => ({ quantity: "0.1" }));

    expect(balanceOf(movements).equals("30")).toBe(true);
  });
});

describe("reversalQuantity", () => {
  it("mirrors the original", () => {
    expect(reversalQuantity({ quantity: "25" }, "25").toFixed(2)).toBe("-25.00");
    expect(reversalQuantity({ quantity: "-4" }).toFixed(2)).toBe("4.00");
  });

  it("refuses when the stock it added has since been used", () => {
    // Reversing a receipt of 25 needs 25 still on hand; only 10 remains.
    expectError(
      () => reversalQuantity({ quantity: "25" }, "10"),
      "INSUFFICIENT_STOCK",
    );
  });

  it("never needs stock to reverse a deduction", () => {
    expect(reversalQuantity({ quantity: "-25" }, "0").toFixed(2)).toBe("25.00");
  });

  it("nets to zero against the original", () => {
    const original = { quantity: "17.5" };
    const mirror = reversalQuantity(original, "17.5");

    expect(balanceOf([original, { quantity: mirror }]).isZero()).toBe(true);
  });
});

describe("needsReorder", () => {
  it("flags stock at or below the level", () => {
    expect(needsReorder("5", "10")).toBe(true);
    expect(needsReorder("10", "10")).toBe(true);
    expect(needsReorder("11", "10")).toBe(false);
  });

  it("never flags when no level is set", () => {
    // A zero level means "not tracked", not "always reorder".
    expect(needsReorder("0", "0")).toBe(false);
  });
});
