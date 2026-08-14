import { describe, expect, it } from "vitest";

import { TaxError } from "./errors";
import {
  computePercentageTax,
  percentageTaxApplies,
} from "./percentage-tax";
import { periodBounds } from "./periods";

describe("computePercentageTax", () => {
  it("computes 3% of quarterly gross sales", () => {
    const result = computePercentageTax("100000", "3");

    expect(result.taxDue.toFixed(2)).toBe("3000.00");
    expect(result.rate.toFixed(2)).toBe("3.00");
  });

  it("rounds to centavos", () => {
    // 123,456.78 x 3% = 3,703.7034
    expect(computePercentageTax("123456.78", "3").taxDue.toFixed(2)).toBe(
      "3703.70",
    );
    // 1,000.50 x 3% = 30.015 -> 30.02 (half away from zero)
    expect(computePercentageTax("1000.50", "3").taxDue.toFixed(2)).toBe("30.02");
  });

  it("uses the historical 1% rate when that is what applied", () => {
    expect(computePercentageTax("250000", "1").taxDue.toFixed(2)).toBe("2500.00");
  });

  it("returns zero tax on zero sales", () => {
    expect(computePercentageTax("0", "3").taxDue.toFixed(2)).toBe("0.00");
  });

  it("includes the derivation, and the period when given", () => {
    const q1 = periodBounds("QUARTERLY", 2026, 1);
    const result = computePercentageTax("100000", "3", q1);

    expect(result.steps).toEqual([
      "Period 2026-01-01 to 2026-03-31",
      "Gross sales = ₱100,000.00",
      "₱100,000.00 x 3% = ₱3,000.00",
    ]);
  });

  it("rejects negative gross sales rather than computing a negative liability", () => {
    expect(() => computePercentageTax("-1", "3")).toThrow(TaxError);

    try {
      computePercentageTax("-1", "3");
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as TaxError).code).toBe("NEGATIVE_GROSS_SALES");
    }
  });

  it("rejects a rate outside 0-100 and a non-numeric one", () => {
    expect(() => computePercentageTax("1000", "-3")).toThrow(TaxError);
    expect(() => computePercentageTax("1000", "150")).toThrow(TaxError);
    expect(() => computePercentageTax("1000", "abc")).toThrow(TaxError);
    expect(() => computePercentageTax("abc", "3")).toThrow(TaxError);
  });
});

describe("percentageTaxApplies", () => {
  it("applies to a non-VAT business on the graduated regime", () => {
    expect(
      percentageTaxApplies({
        registrationType: "NON_VAT_PERCENTAGE",
        incomeTaxRegime: "GRADUATED",
      }),
    ).toBe(true);
  });

  it("applies when the income tax regime is not recorded yet", () => {
    // Defaulting to "applies" is the safe direction: it produces a return to
    // review rather than silently omitting a liability.
    expect(
      percentageTaxApplies({
        registrationType: "NON_VAT_PERCENTAGE",
        incomeTaxRegime: null,
      }),
    ).toBe(true);
  });

  it("does not apply under the 8% gross receipts option", () => {
    // The 8% is in lieu of both income tax and percentage tax — a business on it
    // files no 2551Q at all.
    expect(
      percentageTaxApplies({
        registrationType: "NON_VAT_PERCENTAGE",
        incomeTaxRegime: "EIGHT_PERCENT_GROSS",
      }),
    ).toBe(false);
  });

  it("does not apply to a VAT-registered business", () => {
    expect(
      percentageTaxApplies({
        registrationType: "VAT",
        incomeTaxRegime: "GRADUATED",
      }),
    ).toBe(false);
  });
});
