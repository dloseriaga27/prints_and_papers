import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";

/**
 * Guards the non-negotiable money rule from CLAUDE.md:
 * "Never use JavaScript floating-point arithmetic as the authoritative
 *  financial calculation."
 *
 * These tests also confirm the Prisma 7 client is generated and that the `@/`
 * path alias resolves inside Vitest.
 */
describe("Decimal money arithmetic", () => {
  it("demonstrates why raw JS floats are unusable for money", () => {
    // The exact failures this rule exists to prevent (verified values).
    expect(0.1 + 0.2).toBe(0.30000000000000004);
    // Rounding a price to centavos: 1.005 * 100 lands *below* 100.5, so
    // Math.round() gives 100 instead of 101.
    expect(1.005 * 100).toBe(100.49999999999999);
    expect(Math.round(1.005 * 100) / 100).toBe(1);
    // A 7% rate applied to 100 should be 7, not 7.000000000000001.
    expect(0.07 * 100).not.toBe(7);
  });

  it("adds centavo amounts exactly", () => {
    const total = new Prisma.Decimal("0.1").plus("0.2");

    expect(total.equals("0.3")).toBe(true);
    expect(total.toFixed(2)).toBe("0.30");
  });

  it("computes an area-priced tarpaulin line exactly (PROJECT_SPEC.md §44)", () => {
    // 3 ft x 4 ft = 12 sq.ft. at PHP 150/sq.ft., quantity 2 => PHP 3,600.00
    const width = new Prisma.Decimal("3");
    const height = new Prisma.Decimal("4");
    const ratePerSqFt = new Prisma.Decimal("150");
    const quantity = new Prisma.Decimal("2");

    const area = width.mul(height);
    const unitPrice = area.mul(ratePerSqFt);
    const lineTotal = unitPrice.mul(quantity);

    expect(area.toFixed(2)).toBe("12.00");
    expect(unitPrice.toFixed(2)).toBe("1800.00");
    expect(lineTotal.toFixed(2)).toBe("3600.00");
  });

  it("derives a deposit balance exactly (PROJECT_SPEC.md §44)", () => {
    const total = new Prisma.Decimal("3600.00");
    const deposit = new Prisma.Decimal("2000.00");

    expect(total.minus(deposit).toFixed(2)).toBe("1600.00");
  });

  it("derives a partial-payment balance exactly (PROJECT_SPEC.md §47)", () => {
    const invoice = new Prisma.Decimal("5000.00");
    const payments = ["2000.00", "1500.00"].reduce(
      (sum, amount) => sum.plus(amount),
      new Prisma.Decimal(0),
    );

    expect(payments.toFixed(2)).toBe("3500.00");
    expect(invoice.minus(payments).toFixed(2)).toBe("1500.00");
  });

  it("keeps repeated centavo addition exact where floats drift", () => {
    let decimalSum = new Prisma.Decimal(0);
    let floatSum = 0;

    for (let i = 0; i < 100; i += 1) {
      decimalSum = decimalSum.plus("0.01");
      floatSum += 0.01;
    }

    expect(decimalSum.equals("1")).toBe(true);
    expect(floatSum).not.toBe(1);
  });
});
