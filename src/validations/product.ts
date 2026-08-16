import { z } from "zod";

import { parseDecimal } from "@/lib/money";
import { LENGTH_UNITS, PRICING_TYPES, TAX_CATEGORIES } from "@/lib/pricing";

/**
 * Boundary validation for catalogue products.
 *
 * The rule that matters: a pricing type that measures something needs to know
 * the unit those measurements are in. The database has the same CHECK, but only
 * this can point at the field.
 */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

const decimalInput = z
  .union([z.string().trim().min(1), z.number()])
  .refine((value) => parseDecimal(value) !== null, "Must be a valid number");

const money = decimalInput.refine((value) => {
  const parsed = parseDecimal(value);

  return parsed !== null && !parsed.isNegative();
}, "Cannot be negative");

export const PRODUCT_TYPES = [
  "PHYSICAL_PRODUCT",
  "PRINTING_SERVICE",
  "CUSTOM_PRODUCT",
  "SERVICE",
] as const;

/** Pricing types that are calculated from a measurement. */
const MEASURED_PRICING = new Set(["AREA_SQFT", "AREA_SQM", "LENGTH"]);

/** Everything about a product except its price. */
const productBase = z.strictObject({
  sku: z
    .string()
    .trim()
    .min(1, "A SKU is required")
    .max(40)
    .regex(/^[A-Za-z0-9._-]+$/, "Use letters, numbers, dots, dashes only")
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().min(1, "A name is required").max(200),
  description: optionalText(2000),

  categoryId: z
    .union([z.literal(""), z.uuid("Pick a category")])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),

  productType: z.enum(PRODUCT_TYPES),
  pricingType: z.enum(PRICING_TYPES),
  taxCategory: z.enum(TAX_CATEGORIES).default("NON_TAXABLE"),

  dimensionUnit: z
    .union([z.literal(""), z.enum(LENGTH_UNITS)])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  priceUnit: z
    .union([z.literal(""), z.enum(LENGTH_UNITS)])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),

  minimumCharge: z
    .union([z.literal(""), money])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),

  trackInventory: z.coerce.boolean<boolean>().default(false),
  isActive: z.coerce.boolean<boolean>().default(true),
});

/** Rules that hold whether or not a price is being set. */
function refineProduct(
  product: z.infer<typeof productBase>,
  ctx: z.RefinementCtx,
): void {
  if (
    MEASURED_PRICING.has(product.pricingType) &&
    product.dimensionUnit === undefined
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["dimensionUnit"],
      message: `${product.pricingType} pricing needs the unit measurements are entered in.`,
    });
  }

  // A price unit only means anything for LENGTH, where a roll measured in
  // centimetres may be sold per metre.
  if (product.priceUnit !== undefined && product.pricingType !== "LENGTH") {
    ctx.addIssue({
      code: "custom",
      path: ["priceUnit"],
      message: "A separate price unit only applies to LENGTH pricing.",
    });
  }
}

/**
 * Editing a product. Deliberately has no price field — changing a price is a
 * separate, dated act, so the two cannot be confused at a call site.
 */
export const productDetailsSchema = productBase.superRefine(refineProduct);

export type ProductDetailsInput = z.infer<typeof productDetailsSchema>;

/** Creating a product, which needs an opening price. */
export const productSchema = productBase
  .extend({
    price: money,
    cost: z
      .union([z.literal(""), money])
      .optional()
      .transform((value) => (value === "" ? undefined : value)),
  })
  .superRefine(refineProduct);

export type ProductInput = z.infer<typeof productSchema>;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);

    return (
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }, "Not a real calendar date")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

/**
 * Changing a price.
 *
 * Modelled as "this price applies from this date", not "edit the number", so
 * the previous price keeps its own range and past documents stay explicable.
 */
export const priceChangeSchema = z.strictObject({
  price: money,
  cost: z
    .union([z.literal(""), money])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  effectiveFrom: isoDate,
  reason: optionalText(200),
});

export type PriceChangeInput = z.infer<typeof priceChangeSchema>;

export const categorySchema = z.strictObject({
  name: z.string().trim().min(1, "A name is required").max(120),
  description: optionalText(500),
  sortOrder: z.coerce.number<number>().int().min(0).max(9999).default(0),
  isActive: z.coerce.boolean<boolean>().default(true),
});

export type CategoryInput = z.infer<typeof categorySchema>;
