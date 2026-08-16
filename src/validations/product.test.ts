import { describe, expect, it } from "vitest";

import {
  categorySchema,
  priceChangeSchema,
  productDetailsSchema,
  productSchema,
} from "./product";

/** Everything except the price — what the edit form posts. */
const TARPAULIN_DETAILS = {
  sku: "tarp-std",
  name: "Tarpaulin Printing",
  productType: "PRINTING_SERVICE",
  pricingType: "AREA_SQFT",
  dimensionUnit: "ft",
};

/** What the create form posts. */
const TARPAULIN = { ...TARPAULIN_DETAILS, price: "150" };

describe("productSchema", () => {
  it("accepts an area-priced printing service", () => {
    const result = productSchema.safeParse(TARPAULIN);

    expect(result.success).toBe(true);
    // SKUs are normalised so `tarp-std` and `TARP-STD` cannot both exist.
    expect(result.data?.sku).toBe("TARP-STD");
    expect(result.data?.taxCategory).toBe("NON_TAXABLE");
    expect(result.data?.isActive).toBe(true);
  });

  it("requires a measurement unit for area and length pricing", () => {
    for (const pricingType of ["AREA_SQFT", "AREA_SQM", "LENGTH"]) {
      const result = productSchema.safeParse({
        ...TARPAULIN,
        pricingType,
        dimensionUnit: "",
      });

      expect(result.success, pricingType).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["dimensionUnit"]);
    }
  });

  it("does not require a unit for the other pricing types", () => {
    for (const pricingType of ["FIXED", "QUANTITY", "PAGES", "HOURS", "CUSTOM"]) {
      expect(
        productSchema.safeParse({
          ...TARPAULIN,
          pricingType,
          dimensionUnit: "",
        }).success,
        pricingType,
      ).toBe(true);
    }
  });

  it("rejects a separate price unit unless pricing is by length", () => {
    const result = productSchema.safeParse({
      ...TARPAULIN,
      priceUnit: "m",
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["priceUnit"]);

    expect(
      productSchema.safeParse({
        ...TARPAULIN,
        pricingType: "LENGTH",
        dimensionUnit: "cm",
        priceUnit: "m",
      }).success,
    ).toBe(true);
  });

  it("rejects a negative price, cost or minimum charge", () => {
    expect(productSchema.safeParse({ ...TARPAULIN, price: "-1" }).success).toBe(
      false,
    );
    expect(productSchema.safeParse({ ...TARPAULIN, cost: "-1" }).success).toBe(
      false,
    );
    expect(
      productSchema.safeParse({ ...TARPAULIN, minimumCharge: "-1" }).success,
    ).toBe(false);
  });

  it("allows a zero price", () => {
    // A giveaway or sample line is legitimate; a negative one is not.
    expect(productSchema.safeParse({ ...TARPAULIN, price: "0" }).success).toBe(
      true,
    );
  });

  it("requires a price when creating", () => {
    expect(productSchema.safeParse(TARPAULIN_DETAILS).success).toBe(false);
  });

  it("rejects a SKU with unusable characters", () => {
    for (const sku of ["", "TARP STD", "TARP/STD"]) {
      expect(productSchema.safeParse({ ...TARPAULIN, sku }).success, sku).toBe(
        false,
      );
    }
  });

  it("rejects unknown keys and unknown enum values", () => {
    expect(
      productSchema.safeParse({ ...TARPAULIN, isFeatured: true }).success,
    ).toBe(false);
    expect(
      productSchema.safeParse({ ...TARPAULIN, pricingType: "PER_KILO" }).success,
    ).toBe(false);
    expect(
      productSchema.safeParse({ ...TARPAULIN, productType: "WIDGET" }).success,
    ).toBe(false);
  });
});

describe("productDetailsSchema", () => {
  it("accepts a product without any price fields", () => {
    expect(productDetailsSchema.safeParse(TARPAULIN_DETAILS).success).toBe(true);
  });

  it("refuses a price, so editing cannot silently rewrite one", () => {
    // The separation is the point: a price change must be dated. Because the
    // schema is strict, even sending the key is rejected.
    expect(productDetailsSchema.safeParse(TARPAULIN).success).toBe(false);
    expect(
      productDetailsSchema.safeParse({ ...TARPAULIN_DETAILS, cost: "10" })
        .success,
    ).toBe(false);
  });

  it("still enforces the measurement-unit rule", () => {
    expect(
      productDetailsSchema.safeParse({
        ...TARPAULIN_DETAILS,
        dimensionUnit: "",
      }).success,
    ).toBe(false);
  });
});

describe("priceChangeSchema", () => {
  it("accepts a new price from a date", () => {
    const result = priceChangeSchema.safeParse({
      price: "175.50",
      effectiveFrom: "2027-01-01",
      reason: "Supplier increase",
    });

    expect(result.success).toBe(true);
    expect(result.data?.effectiveFrom.toISOString()).toBe(
      "2027-01-01T00:00:00.000Z",
    );
  });

  it("rejects an impossible date", () => {
    for (const effectiveFrom of ["2027-02-30", "01/01/2027", ""]) {
      expect(
        priceChangeSchema.safeParse({ price: "1", effectiveFrom }).success,
        effectiveFrom,
      ).toBe(false);
    }
  });

  it("rejects a negative or non-numeric price", () => {
    expect(
      priceChangeSchema.safeParse({ price: "-1", effectiveFrom: "2027-01-01" })
        .success,
    ).toBe(false);
    expect(
      priceChangeSchema.safeParse({ price: "abc", effectiveFrom: "2027-01-01" })
        .success,
    ).toBe(false);
  });
});

describe("categorySchema", () => {
  it("accepts a category and defaults its ordering", () => {
    const result = categorySchema.safeParse({ name: "Large Format Printing" });

    expect(result.success).toBe(true);
    expect(result.data?.sortOrder).toBe(0);
    expect(result.data?.isActive).toBe(true);
  });

  it("requires a name", () => {
    expect(categorySchema.safeParse({ name: "  " }).success).toBe(false);
  });
});
