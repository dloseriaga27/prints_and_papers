/**
 * Public surface of the pricing engine (PROJECT_SPEC.md §8).
 *
 * Import from `@/lib/pricing` rather than reaching into the individual files,
 * so POS, orders and quotes all price through the same entry point.
 */

export {
  calculatePrice,
  calculatePriceLine,
  calculatePriceTotals,
} from "./calculate";

export {
  DISCOUNT_TYPES,
  LENGTH_UNITS,
  PRICING_ERROR_CODES,
  PRICING_TYPES,
  PricingError,
  TAX_CATEGORIES,
  type DecimalInput,
  type DiscountInput,
  type DiscountType,
  type LengthUnit,
  type PriceLineInput,
  type PriceLineResult,
  type PriceTotals,
  type PricingErrorCode,
  type PricingType,
  type TaxCategory,
  type TaxInput,
} from "./types";
