import { describe, expect, it } from "vitest";

import {
  LengthUnit as LengthUnitEnum,
  PricingType as PricingTypeEnum,
  TaxCategory as TaxCategoryEnum,
} from "@/generated/prisma/enums";

import { LENGTH_UNITS, PRICING_TYPES, TAX_CATEGORIES } from "./types";

/**
 * The `satisfies` clauses in types.ts stop an *invalid* value being listed, but
 * they cannot catch a *missing* one — adding an enum member to the schema and
 * forgetting it here would silently narrow validation. These tests close that
 * gap.
 */
describe("pricing vocabulary matches the database enums", () => {
  it("covers every PricingType", () => {
    expect([...PRICING_TYPES].sort()).toEqual(
      Object.values(PricingTypeEnum).sort(),
    );
  });

  it("covers every TaxCategory", () => {
    expect([...TAX_CATEGORIES].sort()).toEqual(
      Object.values(TaxCategoryEnum).sort(),
    );
  });

  it("covers every LengthUnit", () => {
    expect([...LENGTH_UNITS].sort()).toEqual(
      Object.values(LengthUnitEnum).sort(),
    );
  });

  it("lists no duplicates", () => {
    for (const values of [PRICING_TYPES, TAX_CATEGORIES, LENGTH_UNITS]) {
      expect(new Set(values).size).toBe(values.length);
    }
  });
});
