import { Prisma } from "@/generated/prisma/client";
import type {
  LengthUnit as PrismaLengthUnit,
  PricingType as PrismaPricingType,
  TaxCategory as PrismaTaxCategory,
} from "@/generated/prisma/enums";

import type { DecimalInput } from "@/lib/money";

export type { DecimalInput };

/**
 * The engine's vocabulary, kept in step with the database.
 *
 * The types come from the generated Prisma enums and the arrays are declared
 * `satisfies` them, so a value that exists in only one of the two places is a
 * compile error. The arrays still exist because the engine needs to *iterate*
 * and validate at runtime, which a type alone cannot do; a test asserts they
 * are exhaustive.
 */

/** Pricing types supported by the engine (CLAUDE.md / PROJECT_SPEC.md §8). */
export const PRICING_TYPES = [
  "FIXED",
  "QUANTITY",
  "AREA_SQFT",
  "AREA_SQM",
  "LENGTH",
  "PAGES",
  "HOURS",
  "CUSTOM",
] as const satisfies readonly PrismaPricingType[];

export type PricingType = PrismaPricingType;

/** Linear units a dimension can be entered in. */
export const LENGTH_UNITS = [
  "mm",
  "cm",
  "m",
  "in",
  "ft",
] as const satisfies readonly PrismaLengthUnit[];

export type LengthUnit = PrismaLengthUnit;

/**
 * Tax treatment of a line (PROJECT_SPEC.md §30).
 *
 * Only TAXABLE produces tax. The others are recorded distinctly rather than
 * collapsed into "no tax", because quarterly reporting must break out exempt
 * and zero-rated sales separately.
 */
export const TAX_CATEGORIES = [
  "TAXABLE",
  "VAT_EXEMPT",
  "ZERO_RATED",
  "NON_TAXABLE",
] as const satisfies readonly PrismaTaxCategory[];

export type TaxCategory = PrismaTaxCategory;

export const DISCOUNT_TYPES = ["PERCENTAGE", "AMOUNT"] as const;

export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export type DiscountInput = {
  type: DiscountType;
  /** Percent (0-100) for PERCENTAGE, or an absolute amount for AMOUNT. */
  value: DecimalInput;
};

export type TaxInput = {
  category: TaxCategory;
  /** Percent, e.g. "12" for 12%. Required when category is TAXABLE. */
  rate?: DecimalInput;
  /**
   * True when the unit price already includes tax, so tax is extracted from
   * the total rather than added to it.
   */
  inclusive?: boolean;
};

export type PriceLineInput = {
  pricingType: PricingType;
  /** Price per billable unit (per sq.ft., per page, per hour, ...). */
  unitPrice: DecimalInput;
  /** Number of items. Positive integer. */
  quantity: DecimalInput;

  /** Required for AREA_SQFT and AREA_SQM. */
  width?: DecimalInput;
  height?: DecimalInput;
  /** Required for LENGTH. */
  length?: DecimalInput;
  /** Required for PAGES. */
  pages?: DecimalInput;
  /** Required for HOURS. */
  hours?: DecimalInput;
  /** Required for CUSTOM: billable units supplied by the caller. */
  customUnits?: DecimalInput;

  /** Unit the width/height/length values are expressed in. Default "ft". */
  dimensionUnit?: LengthUnit;
  /** For LENGTH: the unit `unitPrice` is quoted per. Defaults to dimensionUnit. */
  priceUnit?: LengthUnit;

  discount?: DiscountInput;
  tax?: TaxInput;
};

export type PriceLineResult = {
  pricingType: PricingType;
  /** Billable units for ONE item (e.g. 12 sq.ft. for a 3ft x 4ft tarpaulin). */
  billableUnits: Prisma.Decimal;
  /** Unit of `billableUnits`, for display: "sq.ft.", "page", "hour", ... */
  billableUnitLabel: string;
  unitPrice: Prisma.Decimal;
  quantity: Prisma.Decimal;
  /** Price of one item before discount and tax, rounded to centavos. */
  unitSubtotal: Prisma.Decimal;
  /** unitSubtotal x quantity, rounded to centavos. */
  subtotal: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  /** subtotal - discountAmount. */
  netAmount: Prisma.Decimal;
  taxCategory: TaxCategory;
  taxRate: Prisma.Decimal;
  taxInclusive: boolean;
  taxAmount: Prisma.Decimal;
  /** Amount excluding tax — differs from netAmount only for inclusive tax. */
  taxableBase: Prisma.Decimal;
  total: Prisma.Decimal;
  /** Human-readable derivation, for receipts and audit trails. */
  steps: string[];
};

/**
 * Cart/order level aggregate.
 *
 * Sales are broken out per tax category because quarterly and annual reporting
 * needs those figures separately — deriving them later from stored lines would
 * mean re-implementing this logic in the reporting layer.
 */
export type PriceTotals = {
  lineCount: number;
  subtotal: Prisma.Decimal;
  discountTotal: Prisma.Decimal;
  /** subtotal - discountTotal. Tax-inclusive where a line is inclusive. */
  netTotal: Prisma.Decimal;
  /** Net of tax, taxable lines only. */
  taxableSales: Prisma.Decimal;
  exemptSales: Prisma.Decimal;
  zeroRatedSales: Prisma.Decimal;
  nonTaxableSales: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
  grandTotal: Prisma.Decimal;
};

export const PRICING_ERROR_CODES = [
  "INVALID_NUMBER",
  "INVALID_PRICING_TYPE",
  "INVALID_UNIT_PRICE",
  "INVALID_QUANTITY",
  "MISSING_DIMENSION",
  "INVALID_DIMENSION",
  "INVALID_UNIT",
  "MISSING_PAGES",
  "INVALID_PAGES",
  "MISSING_HOURS",
  "INVALID_HOURS",
  "MISSING_CUSTOM_UNITS",
  "INVALID_CUSTOM_UNITS",
  "INVALID_DISCOUNT_TYPE",
  "INVALID_DISCOUNT",
  "DISCOUNT_EXCEEDS_SUBTOTAL",
  "INVALID_TAX_CATEGORY",
  "MISSING_TAX_RATE",
  "INVALID_TAX_RATE",
  "TAX_RATE_NOT_APPLICABLE",
] as const;

export type PricingErrorCode = (typeof PRICING_ERROR_CODES)[number];

/** Raised when an input cannot produce a valid price. */
export class PricingError extends Error {
  readonly code: PricingErrorCode;
  readonly field: string | undefined;

  constructor(code: PricingErrorCode, message: string, field?: string) {
    super(message);
    this.name = "PricingError";
    this.code = code;
    this.field = field;
  }
}
