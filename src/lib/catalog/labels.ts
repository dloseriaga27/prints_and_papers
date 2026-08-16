import type {
  LengthUnit,
  PricingType,
  ProductType,
  TaxCategory,
} from "@/generated/prisma/enums";

/**
 * Display labels and option lists for the catalogue.
 *
 * This module exists to be importable from a **client** component. It carries
 * no runtime dependencies at all — the enum imports above are type-only and are
 * erased at build time. Importing `@/lib/pricing` here instead would pull the
 * Prisma client, and therefore `node:module`, into the browser bundle.
 *
 * The records are keyed by the generated enum types, so adding a value to the
 * schema without adding a label here is a compile error.
 */

export const PRICING_TYPE_LABELS: Record<PricingType, string> = {
  FIXED: "Fixed price per item",
  QUANTITY: "Price per piece",
  AREA_SQFT: "Per square foot",
  AREA_SQM: "Per square metre",
  LENGTH: "Per linear unit",
  PAGES: "Per page",
  HOURS: "Per hour",
  CUSTOM: "Custom units",
};

/** What one billable unit is called, for price labels like "₱150 /sq.ft.". */
export const PRICING_UNIT_LABELS: Record<PricingType, string> = {
  FIXED: "item",
  QUANTITY: "piece",
  AREA_SQFT: "sq.ft.",
  AREA_SQM: "sq.m.",
  LENGTH: "unit",
  PAGES: "page",
  HOURS: "hour",
  CUSTOM: "unit",
};

export const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  PHYSICAL_PRODUCT: "Physical product",
  PRINTING_SERVICE: "Printing service",
  CUSTOM_PRODUCT: "Custom product",
  SERVICE: "Service",
};

export const TAX_CATEGORY_LABELS: Record<TaxCategory, string> = {
  NON_TAXABLE: "Not subject to tax",
  TAXABLE: "Taxable",
  VAT_EXEMPT: "VAT-exempt",
  ZERO_RATED: "Zero-rated",
};

export const LENGTH_UNIT_LABELS: Record<LengthUnit, string> = {
  mm: "mm",
  cm: "cm",
  m: "m",
  in: "in",
  ft: "ft",
};

/** Pricing types calculated from a measurement, which need a dimension unit. */
export const MEASURED_PRICING_TYPES: readonly PricingType[] = [
  "AREA_SQFT",
  "AREA_SQM",
  "LENGTH",
];

export function isMeasuredPricing(pricingType: string): boolean {
  return (MEASURED_PRICING_TYPES as readonly string[]).includes(pricingType);
}

/**
 * Safe lookups for a value that is only a `string` at the call site — form
 * state, or a column read back before narrowing. An unrecognised value falls
 * back rather than rendering `undefined`.
 */
export function pricingUnitLabel(pricingType: string, fallback = "unit"): string {
  return (PRICING_UNIT_LABELS as Record<string, string>)[pricingType] ?? fallback;
}

export function pricingTypeLabel(pricingType: string): string {
  return (
    (PRICING_TYPE_LABELS as Record<string, string>)[pricingType] ?? pricingType
  );
}

export function productTypeLabel(productType: string): string {
  return (
    (PRODUCT_TYPE_LABELS as Record<string, string>)[productType] ?? productType
  );
}

/** Option lists, in the order they should appear in a select. */
export const PRICING_TYPE_OPTIONS = Object.keys(
  PRICING_TYPE_LABELS,
) as PricingType[];

export const PRODUCT_TYPE_OPTIONS = Object.keys(
  PRODUCT_TYPE_LABELS,
) as ProductType[];

export const LENGTH_UNIT_OPTIONS = Object.keys(
  LENGTH_UNIT_LABELS,
) as LengthUnit[];

export const TAX_CATEGORY_OPTIONS = Object.keys(
  TAX_CATEGORY_LABELS,
) as TaxCategory[];
