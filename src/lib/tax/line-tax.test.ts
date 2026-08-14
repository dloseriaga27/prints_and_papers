import { describe, expect, it } from "vitest";

import { calculatePrice, calculatePriceLine } from "@/lib/pricing";

import { TaxError } from "./errors";
import { chargesLineTax, resolveLineTax } from "./line-tax";

describe("resolveLineTax — non-VAT / percentage tax", () => {
  it("adds no tax to an invoice line", () => {
    // The 3% is the seller's own tax on quarterly gross sales (NIRC Sec. 116).
    // It is not charged to the customer and must not appear on the invoice.
    expect(resolveLineTax("NON_VAT_PERCENTAGE")).toEqual({
      category: "NON_TAXABLE",
    });
  });

  it("ignores any rate offered, because none belongs on the line", () => {
    expect(resolveLineTax("NON_VAT_PERCENTAGE", "3")).toEqual({
      category: "NON_TAXABLE",
    });
  });

  it("leaves the customer's total equal to the price", () => {
    const line = calculatePriceLine({
      pricingType: "AREA_SQFT",
      unitPrice: "150",
      quantity: "2",
      width: "3",
      height: "4",
      tax: resolveLineTax("NON_VAT_PERCENTAGE"),
    });

    expect(line.subtotal.toFixed(2)).toBe("3600.00");
    expect(line.taxAmount.toFixed(2)).toBe("0.00");
    expect(line.total.toFixed(2)).toBe("3600.00");
  });

  it("reports the sale as non-taxable, not as taxable at 0%", () => {
    // Quarterly reporting has to break these out separately, so the category
    // must carry the distinction.
    const { totals } = calculatePrice([
      {
        pricingType: "FIXED",
        unitPrice: "1000",
        quantity: "1",
        tax: resolveLineTax("NON_VAT_PERCENTAGE"),
      },
    ]);

    expect(totals.nonTaxableSales.toFixed(2)).toBe("1000.00");
    expect(totals.taxableSales.toFixed(2)).toBe("0.00");
    expect(totals.taxTotal.toFixed(2)).toBe("0.00");
    expect(totals.grandTotal.toFixed(2)).toBe("1000.00");
  });
});

describe("resolveLineTax — VAT", () => {
  it("charges the supplied rate on the line, exclusive", () => {
    expect(resolveLineTax("VAT", "12")).toEqual({
      category: "TAXABLE",
      rate: "12",
      inclusive: false,
    });
  });

  it("passes a Decimal-safe rate string through to the engine", () => {
    const line = calculatePriceLine({
      pricingType: "FIXED",
      unitPrice: "1000",
      quantity: "1",
      tax: resolveLineTax("VAT", "12"),
    });

    expect(line.taxAmount.toFixed(2)).toBe("120.00");
    expect(line.total.toFixed(2)).toBe("1120.00");
  });

  it("refuses to price a VAT line without a rate in force", () => {
    expect(() => resolveLineTax("VAT")).toThrow(TaxError);
    expect(() => resolveLineTax("VAT", null)).toThrow(TaxError);

    try {
      resolveLineTax("VAT");
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as TaxError).code).toBe("NO_RATE_IN_EFFECT");
    }
  });

  it("rejects a rate that is not a number", () => {
    expect(() => resolveLineTax("VAT", "twelve")).toThrow(TaxError);
  });
});

describe("resolveLineTax — VAT-exempt", () => {
  it("records the exemption as its own category", () => {
    expect(resolveLineTax("VAT_EXEMPT")).toEqual({ category: "VAT_EXEMPT" });
  });

  it("keeps exempt sales separate in the totals", () => {
    const { totals } = calculatePrice([
      {
        pricingType: "FIXED",
        unitPrice: "500",
        quantity: "1",
        tax: resolveLineTax("VAT_EXEMPT"),
      },
    ]);

    expect(totals.exemptSales.toFixed(2)).toBe("500.00");
    expect(totals.nonTaxableSales.toFixed(2)).toBe("0.00");
  });
});

describe("chargesLineTax", () => {
  it("is true only for a VAT registration", () => {
    expect(chargesLineTax("VAT")).toBe(true);
    expect(chargesLineTax("NON_VAT_PERCENTAGE")).toBe(false);
    expect(chargesLineTax("VAT_EXEMPT")).toBe(false);
  });
});
