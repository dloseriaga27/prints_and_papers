import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";

import {
  formatPeso,
  formatUnits,
  isWholeNumber,
  parseDecimal,
  roundMoney,
  sumMoney,
} from "./money";

describe("parseDecimal", () => {
  it("accepts strings, numbers and Decimals", () => {
    expect(parseDecimal("150.25")?.toFixed(2)).toBe("150.25");
    expect(parseDecimal(150.25)?.toFixed(2)).toBe("150.25");
    expect(parseDecimal(new Prisma.Decimal("150.25"))?.toFixed(2)).toBe("150.25");
  });

  it("returns null for anything that cannot be a number", () => {
    expect(parseDecimal("abc")).toBeNull();
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("12,50")).toBeNull();
    expect(parseDecimal(Number.NaN)).toBeNull();
    expect(parseDecimal(Number.POSITIVE_INFINITY)).toBeNull();
    expect(parseDecimal(Number.NEGATIVE_INFINITY)).toBeNull();
  });

  it("preserves the exact digits given as a string", () => {
    expect(parseDecimal("0.1")?.plus("0.2").equals("0.3")).toBe(true);
  });
});

describe("roundMoney", () => {
  it("rounds half away from zero, where Math.round() on floats fails", () => {
    expect(roundMoney(new Prisma.Decimal("1.005")).toFixed(2)).toBe("1.01");
    expect(roundMoney(new Prisma.Decimal("2.675")).toFixed(2)).toBe("2.68");
    expect(roundMoney(new Prisma.Decimal("-1.005")).toFixed(2)).toBe("-1.01");
  });

  it("leaves centavo amounts untouched", () => {
    expect(roundMoney(new Prisma.Decimal("3600.00")).toFixed(2)).toBe("3600.00");
  });
});

describe("sumMoney", () => {
  it("returns zero for an empty list", () => {
    expect(sumMoney([]).toFixed(2)).toBe("0.00");
  });

  it("adds exactly", () => {
    const values = ["2000.00", "1500.00", "0.01"].map(
      (value) => new Prisma.Decimal(value),
    );

    expect(sumMoney(values).toFixed(2)).toBe("3500.01");
  });
});

describe("formatPeso", () => {
  it("groups thousands and always shows centavos", () => {
    expect(formatPeso(new Prisma.Decimal("1800"))).toBe("₱1,800.00");
    expect(formatPeso(new Prisma.Decimal("0"))).toBe("₱0.00");
    expect(formatPeso(new Prisma.Decimal("999"))).toBe("₱999.00");
    expect(formatPeso(new Prisma.Decimal("1234567.5"))).toBe("₱1,234,567.50");
  });

  it("puts the sign before the peso symbol", () => {
    expect(formatPeso(new Prisma.Decimal("-360.5"))).toBe("-₱360.50");
  });

  it("rounds to centavos rather than truncating", () => {
    expect(formatPeso(new Prisma.Decimal("1.005"))).toBe("₱1.01");
  });
});

describe("formatUnits", () => {
  it("drops trailing zeros", () => {
    expect(formatUnits(new Prisma.Decimal("12.0000"))).toBe("12");
    expect(formatUnits(new Prisma.Decimal("2.50"))).toBe("2.5");
  });

  it("caps at four decimal places", () => {
    expect(formatUnits(new Prisma.Decimal("10.76391041670972"))).toBe("10.7639");
  });

  it("never uses exponential notation", () => {
    expect(formatUnits(new Prisma.Decimal("0.0001"))).toBe("0.0001");
    expect(formatUnits(new Prisma.Decimal("1e21"))).toBe(
      "1000000000000000000000",
    );
  });
});

describe("isWholeNumber", () => {
  it("distinguishes whole from fractional values", () => {
    expect(isWholeNumber(new Prisma.Decimal("100"))).toBe(true);
    expect(isWholeNumber(new Prisma.Decimal("100.5"))).toBe(false);
  });
});
