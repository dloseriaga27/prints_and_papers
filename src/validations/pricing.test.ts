import { describe, expect, it } from "vitest";

import { calculatePriceLine } from "@/lib/pricing";

import {
  parsePriceLineInput,
  priceCartSchema,
  priceLineInputSchema,
} from "./pricing";

describe("priceLineInputSchema", () => {
  it("accepts a well-formed area line and feeds the engine unchanged", () => {
    const parsed = parsePriceLineInput({
      pricingType: "AREA_SQFT",
      unitPrice: "150",
      quantity: "2",
      width: "3",
      height: "4",
      dimensionUnit: "ft",
      tax: { category: "TAXABLE", rate: "12" },
    });

    expect(calculatePriceLine(parsed).total.toFixed(2)).toBe("4032.00");
  });

  it("rejects unknown keys, so a client cannot smuggle extra fields", () => {
    const result = priceLineInputSchema.safeParse({
      pricingType: "FIXED",
      unitPrice: "100",
      quantity: "1",
      total: "1",
    });

    expect(result.success).toBe(false);
  });

  it("rejects unknown enum members", () => {
    expect(
      priceLineInputSchema.safeParse({
        pricingType: "PER_KILO",
        unitPrice: "100",
        quantity: "1",
      }).success,
    ).toBe(false);

    expect(
      priceLineInputSchema.safeParse({
        pricingType: "AREA_SQFT",
        unitPrice: "100",
        quantity: "1",
        width: "3",
        height: "4",
        dimensionUnit: "yards",
      }).success,
    ).toBe(false);
  });

  it("rejects values that are not numbers", () => {
    for (const unitPrice of ["", "abc", "12,50", Number.NaN]) {
      expect(
        priceLineInputSchema.safeParse({
          pricingType: "FIXED",
          unitPrice,
          quantity: "1",
        }).success,
      ).toBe(false);
    }
  });

  it("flags a missing dimension against the field a form can highlight", () => {
    const result = priceLineInputSchema.safeParse({
      pricingType: "AREA_SQFT",
      unitPrice: "150",
      quantity: "1",
      width: "3",
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ["height"],
    ]);
  });

  it("requires the field each pricing type is measured by", () => {
    const cases = [
      { pricingType: "LENGTH", field: "length" },
      { pricingType: "PAGES", field: "pages" },
      { pricingType: "HOURS", field: "hours" },
      { pricingType: "CUSTOM", field: "customUnits" },
    ] as const;

    for (const { pricingType, field } of cases) {
      const result = priceLineInputSchema.safeParse({
        pricingType,
        unitPrice: "100",
        quantity: "1",
      });

      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual([field]);
    }
  });

  it("needs no extra field for FIXED and QUANTITY", () => {
    for (const pricingType of ["FIXED", "QUANTITY"] as const) {
      expect(
        priceLineInputSchema.safeParse({
          pricingType,
          unitPrice: "100",
          quantity: "1",
        }).success,
      ).toBe(true);
    }
  });
});

describe("priceCartSchema", () => {
  it("requires at least one line", () => {
    expect(priceCartSchema.safeParse([]).success).toBe(false);
  });

  it("accepts multiple valid lines", () => {
    expect(
      priceCartSchema.safeParse([
        { pricingType: "FIXED", unitPrice: "100", quantity: "1" },
        { pricingType: "PAGES", unitPrice: "3", quantity: "1", pages: "50" },
      ]).success,
    ).toBe(true);
  });
});
