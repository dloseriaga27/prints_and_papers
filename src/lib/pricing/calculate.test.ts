import { describe, expect, it } from "vitest";

import {
  calculatePrice,
  calculatePriceLine,
  calculatePriceTotals,
  PricingError,
  type PriceLineInput,
} from ".";

/**
 * Pricing engine tests (CLAUDE.md — "Testing / Pricing": fixed pricing,
 * quantity, dimensions, discounts, tax).
 *
 * Expected figures are derived from PROJECT_SPEC.md §8 and §44 where the spec
 * states them, and by hand otherwise — never by copying what the code printed.
 */

/** Asserts the call throws a `PricingError` with the given code and field. */
function expectPricingError(
  input: PriceLineInput,
  code: string,
  field?: string,
): void {
  let thrown: unknown;

  try {
    calculatePriceLine(input);
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toBeInstanceOf(PricingError);
  const error = thrown as PricingError;
  expect(error.code).toBe(code);

  if (field !== undefined) {
    expect(error.field).toBe(field);
  }
}

describe("calculatePriceLine — pricing types", () => {
  it("FIXED: 1 item x PHP 100 = PHP 100 (PROJECT_SPEC.md §8)", () => {
    const line = calculatePriceLine({
      pricingType: "FIXED",
      unitPrice: "100",
      quantity: "1",
    });

    expect(line.billableUnits.toFixed(2)).toBe("1.00");
    expect(line.billableUnitLabel).toBe("item");
    expect(line.subtotal.toFixed(2)).toBe("100.00");
    expect(line.total.toFixed(2)).toBe("100.00");
  });

  it("QUANTITY: 100 cards x PHP 5 = PHP 500 (PROJECT_SPEC.md §8)", () => {
    const line = calculatePriceLine({
      pricingType: "QUANTITY",
      unitPrice: "5",
      quantity: "100",
    });

    expect(line.unitSubtotal.toFixed(2)).toBe("5.00");
    expect(line.subtotal.toFixed(2)).toBe("500.00");
    expect(line.total.toFixed(2)).toBe("500.00");
  });

  it("AREA_SQFT: 3 ft x 4 ft at PHP 150/sq.ft. = PHP 1,800 (PROJECT_SPEC.md §8)", () => {
    const line = calculatePriceLine({
      pricingType: "AREA_SQFT",
      unitPrice: "150",
      quantity: "1",
      width: "3",
      height: "4",
    });

    expect(line.billableUnits.toFixed(2)).toBe("12.00");
    expect(line.billableUnitLabel).toBe("sq.ft.");
    expect(line.total.toFixed(2)).toBe("1800.00");
  });

  it("AREA_SQFT: the same tarpaulin x 2 = PHP 3,600 (PROJECT_SPEC.md §44)", () => {
    const line = calculatePriceLine({
      pricingType: "AREA_SQFT",
      unitPrice: "150",
      quantity: "2",
      width: "3",
      height: "4",
    });

    expect(line.unitSubtotal.toFixed(2)).toBe("1800.00");
    expect(line.subtotal.toFixed(2)).toBe("3600.00");
  });

  it("AREA_SQM: 100 cm x 200 cm = 2 sq.m. at PHP 500 = PHP 1,000", () => {
    const line = calculatePriceLine({
      pricingType: "AREA_SQM",
      unitPrice: "500",
      quantity: "1",
      width: "100",
      height: "200",
      dimensionUnit: "cm",
    });

    expect(line.billableUnits.toFixed(4)).toBe("2.0000");
    expect(line.billableUnitLabel).toBe("sq.m.");
    expect(line.total.toFixed(2)).toBe("1000.00");
  });

  it("AREA_SQFT: converts metric dimensions (1 sq.m = 10.7639104167 sq.ft)", () => {
    // 100 cm x 200 cm = 2 sq.m = 21.5278208334 sq.ft; x PHP 150 = PHP 3,229.17
    const line = calculatePriceLine({
      pricingType: "AREA_SQFT",
      unitPrice: "150",
      quantity: "1",
      width: "100",
      height: "200",
      dimensionUnit: "cm",
    });

    expect(line.billableUnits.toFixed(6)).toBe("21.527821");
    expect(line.total.toFixed(2)).toBe("3229.17");
  });

  it("LENGTH: 250 cm priced per metre at PHP 120 = PHP 300", () => {
    const line = calculatePriceLine({
      pricingType: "LENGTH",
      unitPrice: "120",
      quantity: "1",
      length: "250",
      dimensionUnit: "cm",
      priceUnit: "m",
    });

    expect(line.billableUnits.toFixed(2)).toBe("2.50");
    expect(line.billableUnitLabel).toBe("m");
    expect(line.total.toFixed(2)).toBe("300.00");
    expect(line.steps).toContain("250 cm = 2.5 m");
  });

  it("LENGTH: defaults the price unit to the entered unit", () => {
    const line = calculatePriceLine({
      pricingType: "LENGTH",
      unitPrice: "80",
      quantity: "1",
      length: "3",
      dimensionUnit: "ft",
    });

    expect(line.billableUnits.toFixed(2)).toBe("3.00");
    expect(line.total.toFixed(2)).toBe("240.00");
  });

  it("PAGES: 50 pages x PHP 3 = PHP 150 (PROJECT_SPEC.md §8)", () => {
    const line = calculatePriceLine({
      pricingType: "PAGES",
      unitPrice: "3",
      quantity: "1",
      pages: "50",
    });

    expect(line.billableUnitLabel).toBe("page");
    expect(line.total.toFixed(2)).toBe("150.00");
  });

  it("PAGES: quantity is copies, so 50 pages x 3 copies bills 3 x PHP 150", () => {
    const line = calculatePriceLine({
      pricingType: "PAGES",
      unitPrice: "3",
      quantity: "3",
      pages: "50",
    });

    expect(line.unitSubtotal.toFixed(2)).toBe("150.00");
    expect(line.subtotal.toFixed(2)).toBe("450.00");
  });

  it("HOURS: 2.5 hours x PHP 400 = PHP 1,000", () => {
    const line = calculatePriceLine({
      pricingType: "HOURS",
      unitPrice: "400",
      quantity: "1",
      hours: "2.5",
    });

    expect(line.billableUnitLabel).toBe("hour");
    expect(line.total.toFixed(2)).toBe("1000.00");
  });

  it("CUSTOM: bills caller-supplied units", () => {
    const line = calculatePriceLine({
      pricingType: "CUSTOM",
      unitPrice: "12.75",
      quantity: "1",
      customUnits: "8",
    });

    expect(line.billableUnits.toFixed(2)).toBe("8.00");
    expect(line.total.toFixed(2)).toBe("102.00");
  });

  it("allows a zero price (freebie or reprint) but not a negative one", () => {
    const free = calculatePriceLine({
      pricingType: "QUANTITY",
      unitPrice: "0",
      quantity: "10",
    });

    expect(free.total.toFixed(2)).toBe("0.00");

    expectPricingError(
      { pricingType: "QUANTITY", unitPrice: "-1", quantity: "1" },
      "INVALID_UNIT_PRICE",
      "unitPrice",
    );
  });
});

describe("calculatePriceLine — rounding policy", () => {
  it("keeps the printed line self-consistent: unit price x quantity = subtotal", () => {
    // A repeating area: 1 ft x 1 ft in centimetres priced per sq.ft.
    const line = calculatePriceLine({
      pricingType: "AREA_SQFT",
      unitPrice: "137.77",
      quantity: "7",
      width: "63.5",
      height: "41.3",
      dimensionUnit: "cm",
    });

    // This is the invariant the rounding order exists to protect — a receipt
    // reader must be able to reproduce the line total.
    expect(line.subtotal.equals(line.unitSubtotal.mul(line.quantity))).toBe(
      true,
    );
    expect(line.unitSubtotal.decimalPlaces()).toBeLessThanOrEqual(2);
    expect(line.subtotal.decimalPlaces()).toBeLessThanOrEqual(2);
  });

  it("never rounds billable units", () => {
    const line = calculatePriceLine({
      pricingType: "AREA_SQFT",
      unitPrice: "100",
      quantity: "1",
      width: "1",
      height: "1",
      dimensionUnit: "m",
    });

    // 1 sq.m in sq.ft. is 10.76391041670972... — retained, not truncated to 2dp.
    expect(line.billableUnits.decimalPlaces()).toBeGreaterThan(2);
    expect(line.billableUnits.toFixed(4)).toBe("10.7639");
  });

  it("rounds centavos half away from zero", () => {
    // 1 unit x PHP 1.005 => PHP 1.01, the case raw JS floats get wrong.
    const line = calculatePriceLine({
      pricingType: "FIXED",
      unitPrice: "1.005",
      quantity: "1",
    });

    expect(line.subtotal.toFixed(2)).toBe("1.01");
  });
});

describe("calculatePriceLine — discounts", () => {
  it("applies a percentage discount to the line subtotal", () => {
    const line = calculatePriceLine({
      pricingType: "AREA_SQFT",
      unitPrice: "150",
      quantity: "2",
      width: "3",
      height: "4",
      discount: { type: "PERCENTAGE", value: "10" },
    });

    expect(line.subtotal.toFixed(2)).toBe("3600.00");
    expect(line.discountAmount.toFixed(2)).toBe("360.00");
    expect(line.netAmount.toFixed(2)).toBe("3240.00");
    expect(line.total.toFixed(2)).toBe("3240.00");
  });

  it("applies an absolute discount", () => {
    const line = calculatePriceLine({
      pricingType: "QUANTITY",
      unitPrice: "5",
      quantity: "100",
      discount: { type: "AMOUNT", value: "50.50" },
    });

    expect(line.discountAmount.toFixed(2)).toBe("50.50");
    expect(line.netAmount.toFixed(2)).toBe("449.50");
  });

  it("allows a 100% discount", () => {
    const line = calculatePriceLine({
      pricingType: "FIXED",
      unitPrice: "250",
      quantity: "1",
      discount: { type: "PERCENTAGE", value: "100" },
    });

    expect(line.netAmount.toFixed(2)).toBe("0.00");
  });

  it("rejects an absolute discount larger than the line", () => {
    expectPricingError(
      {
        pricingType: "FIXED",
        unitPrice: "1800",
        quantity: "1",
        discount: { type: "AMOUNT", value: "2000" },
      },
      "DISCOUNT_EXCEEDS_SUBTOTAL",
      "discount.value",
    );
  });

  it("rejects a percentage above 100 and a negative discount", () => {
    expectPricingError(
      {
        pricingType: "FIXED",
        unitPrice: "100",
        quantity: "1",
        discount: { type: "PERCENTAGE", value: "120" },
      },
      "INVALID_DISCOUNT",
    );

    expectPricingError(
      {
        pricingType: "FIXED",
        unitPrice: "100",
        quantity: "1",
        discount: { type: "AMOUNT", value: "-5" },
      },
      "INVALID_DISCOUNT",
    );
  });
});

describe("calculatePriceLine — tax", () => {
  it("defaults to NON_TAXABLE rather than guessing a rate", () => {
    // The business's VAT status is unconfirmed (BIR_REQUIREMENTS.md Q4), so no
    // tax may be invented by the engine.
    const line = calculatePriceLine({
      pricingType: "FIXED",
      unitPrice: "1000",
      quantity: "1",
    });

    expect(line.taxCategory).toBe("NON_TAXABLE");
    expect(line.taxRate.toFixed(2)).toBe("0.00");
    expect(line.taxAmount.toFixed(2)).toBe("0.00");
    expect(line.total.toFixed(2)).toBe("1000.00");
  });

  it("adds exclusive tax on top of the net amount", () => {
    const line = calculatePriceLine({
      pricingType: "AREA_SQFT",
      unitPrice: "150",
      quantity: "2",
      width: "3",
      height: "4",
      discount: { type: "PERCENTAGE", value: "10" },
      tax: { category: "TAXABLE", rate: "12" },
    });

    expect(line.taxableBase.toFixed(2)).toBe("3240.00");
    expect(line.taxAmount.toFixed(2)).toBe("388.80");
    expect(line.total.toFixed(2)).toBe("3628.80");
  });

  it("extracts inclusive tax from the net amount", () => {
    const line = calculatePriceLine({
      pricingType: "FIXED",
      unitPrice: "1120",
      quantity: "1",
      tax: { category: "TAXABLE", rate: "12", inclusive: true },
    });

    expect(line.taxableBase.toFixed(2)).toBe("1000.00");
    expect(line.taxAmount.toFixed(2)).toBe("120.00");
    expect(line.total.toFixed(2)).toBe("1120.00");
  });

  it("keeps base + tax exactly equal to the net amount when inclusive", () => {
    // PHP 1,000 inclusive of 12% has no exact split: 892.857142... The base is
    // rounded and the tax taken by subtraction so the invoice still balances.
    const line = calculatePriceLine({
      pricingType: "FIXED",
      unitPrice: "1000",
      quantity: "1",
      tax: { category: "TAXABLE", rate: "12", inclusive: true },
    });

    expect(line.taxableBase.toFixed(2)).toBe("892.86");
    expect(line.taxAmount.toFixed(2)).toBe("107.14");
    expect(line.taxableBase.plus(line.taxAmount).equals(line.netAmount)).toBe(
      true,
    );
  });

  it("records exempt and zero-rated lines distinctly, with no tax", () => {
    for (const category of ["VAT_EXEMPT", "ZERO_RATED", "NON_TAXABLE"] as const) {
      const line = calculatePriceLine({
        pricingType: "FIXED",
        unitPrice: "500",
        quantity: "1",
        tax: { category },
      });

      expect(line.taxCategory).toBe(category);
      expect(line.taxAmount.toFixed(2)).toBe("0.00");
      expect(line.total.toFixed(2)).toBe("500.00");
    }
  });

  it("rejects a rate on a non-taxable line instead of ignoring it", () => {
    expectPricingError(
      {
        pricingType: "FIXED",
        unitPrice: "500",
        quantity: "1",
        tax: { category: "VAT_EXEMPT", rate: "12" },
      },
      "TAX_RATE_NOT_APPLICABLE",
      "tax.rate",
    );
  });

  it("requires a rate for a taxable line", () => {
    expectPricingError(
      {
        pricingType: "FIXED",
        unitPrice: "500",
        quantity: "1",
        tax: { category: "TAXABLE" },
      },
      "MISSING_TAX_RATE",
      "tax.rate",
    );
  });

  it("rejects an out-of-range rate", () => {
    expectPricingError(
      {
        pricingType: "FIXED",
        unitPrice: "500",
        quantity: "1",
        tax: { category: "TAXABLE", rate: "120" },
      },
      "INVALID_TAX_RATE",
      "tax.rate",
    );
  });
});

describe("calculatePriceLine — validation", () => {
  it("requires both dimensions for area pricing", () => {
    expectPricingError(
      { pricingType: "AREA_SQFT", unitPrice: "150", quantity: "1", width: "3" },
      "MISSING_DIMENSION",
      "height",
    );
  });

  it("rejects zero and negative dimensions", () => {
    expectPricingError(
      {
        pricingType: "AREA_SQFT",
        unitPrice: "150",
        quantity: "1",
        width: "0",
        height: "4",
      },
      "INVALID_DIMENSION",
      "width",
    );

    expectPricingError(
      {
        pricingType: "AREA_SQFT",
        unitPrice: "150",
        quantity: "1",
        width: "3",
        height: "-4",
      },
      "INVALID_DIMENSION",
      "height",
    );
  });

  it("rejects a non-whole or non-positive quantity", () => {
    for (const quantity of ["0", "-2", "2.5"]) {
      expectPricingError(
        { pricingType: "FIXED", unitPrice: "100", quantity },
        "INVALID_QUANTITY",
        "quantity",
      );
    }
  });

  it("rejects a fractional page count", () => {
    expectPricingError(
      { pricingType: "PAGES", unitPrice: "3", quantity: "1", pages: "50.5" },
      "INVALID_PAGES",
      "pages",
    );
  });

  it("rejects values that are not numbers at all", () => {
    expectPricingError(
      { pricingType: "FIXED", unitPrice: "abc", quantity: "1" },
      "INVALID_NUMBER",
      "unitPrice",
    );

    expectPricingError(
      { pricingType: "FIXED", unitPrice: Number.NaN, quantity: "1" },
      "INVALID_NUMBER",
      "unitPrice",
    );

    expectPricingError(
      { pricingType: "FIXED", unitPrice: Number.POSITIVE_INFINITY, quantity: "1" },
      "INVALID_NUMBER",
      "unitPrice",
    );
  });

  it("rejects unknown pricing types and units", () => {
    expectPricingError(
      {
        pricingType: "PER_KILO" as never,
        unitPrice: "100",
        quantity: "1",
      },
      "INVALID_PRICING_TYPE",
      "pricingType",
    );

    expectPricingError(
      {
        pricingType: "AREA_SQFT",
        unitPrice: "150",
        quantity: "1",
        width: "3",
        height: "4",
        dimensionUnit: "yards" as never,
      },
      "INVALID_UNIT",
      "dimensionUnit",
    );
  });
});

describe("calculatePriceLine — calculation details", () => {
  it("returns the full derivation for a tarpaulin line", () => {
    const line = calculatePriceLine({
      pricingType: "AREA_SQFT",
      unitPrice: "150",
      quantity: "2",
      width: "3",
      height: "4",
      discount: { type: "PERCENTAGE", value: "10" },
      tax: { category: "TAXABLE", rate: "12" },
    });

    expect(line.steps).toEqual([
      "3 ft x 4 ft = 12 sq.ft.",
      "12 sq.ft. x ₱150.00 = ₱1,800.00",
      "₱1,800.00 x 2 = ₱3,600.00",
      "Less 10% discount = -₱360.00",
      "Tax 12% added on ₱3,240.00 = ₱388.80",
      "Total = ₱3,628.80",
    ]);
  });

  it("omits the quantity step for a single item", () => {
    const line = calculatePriceLine({
      pricingType: "FIXED",
      unitPrice: "100",
      quantity: "1",
    });

    expect(line.steps).toEqual([
      "1 item x ₱100.00 = ₱100.00",
      "Not subject to tax",
      "Total = ₱100.00",
    ]);
  });
});

describe("calculatePriceTotals", () => {
  it("returns zeros for an empty cart", () => {
    const totals = calculatePriceTotals([]);

    expect(totals.lineCount).toBe(0);
    expect(totals.subtotal.toFixed(2)).toBe("0.00");
    expect(totals.grandTotal.toFixed(2)).toBe("0.00");
  });

  it("breaks sales out per tax category for reporting", () => {
    const { totals } = calculatePrice([
      // Taxable, exclusive: 1,000 + 120 tax
      {
        pricingType: "FIXED",
        unitPrice: "1000",
        quantity: "1",
        tax: { category: "TAXABLE", rate: "12" },
      },
      // Taxable, inclusive: 1,120 gross => 1,000 base + 120 tax
      {
        pricingType: "FIXED",
        unitPrice: "1120",
        quantity: "1",
        tax: { category: "TAXABLE", rate: "12", inclusive: true },
      },
      { pricingType: "FIXED", unitPrice: "500", quantity: "1", tax: { category: "VAT_EXEMPT" } },
      { pricingType: "FIXED", unitPrice: "300", quantity: "1", tax: { category: "ZERO_RATED" } },
      { pricingType: "FIXED", unitPrice: "200", quantity: "1" },
    ]);

    expect(totals.lineCount).toBe(5);
    expect(totals.subtotal.toFixed(2)).toBe("3120.00");
    expect(totals.discountTotal.toFixed(2)).toBe("0.00");
    expect(totals.netTotal.toFixed(2)).toBe("3120.00");
    // Taxable sales are net of tax, so the inclusive line contributes 1,000.
    expect(totals.taxableSales.toFixed(2)).toBe("2000.00");
    expect(totals.exemptSales.toFixed(2)).toBe("500.00");
    expect(totals.zeroRatedSales.toFixed(2)).toBe("300.00");
    expect(totals.nonTaxableSales.toFixed(2)).toBe("200.00");
    expect(totals.taxTotal.toFixed(2)).toBe("240.00");
    // 1,120 + 1,120 + 500 + 300 + 200
    expect(totals.grandTotal.toFixed(2)).toBe("3240.00");
  });

  it("sums many centavo lines without drift", () => {
    const { totals } = calculatePrice(
      Array.from({ length: 100 }, () => ({
        pricingType: "FIXED" as const,
        unitPrice: "0.01",
        quantity: "1",
      })),
    );

    expect(totals.grandTotal.equals("1")).toBe(true);
  });

  it("propagates a PricingError from any line in the cart", () => {
    expect(() =>
      calculatePrice([
        { pricingType: "FIXED", unitPrice: "100", quantity: "1" },
        { pricingType: "AREA_SQFT", unitPrice: "150", quantity: "1" },
      ]),
    ).toThrow(PricingError);
  });
});
