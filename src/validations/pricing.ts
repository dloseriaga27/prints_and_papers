import { z } from "zod";

import { parseDecimal } from "@/lib/money";
import {
  DISCOUNT_TYPES,
  LENGTH_UNITS,
  PRICING_TYPES,
  TAX_CATEGORIES,
  type PriceLineInput,
} from "@/lib/pricing";

/**
 * Boundary validation for pricing input (CLAUDE.md — "Add Zod validation").
 *
 * This is the *shape* gate for anything arriving from a browser: known keys
 * only, known enum members only, numbers that are actually numbers. The
 * arithmetic rules (dimensions required per pricing type, discount not
 * exceeding the line, tax rate range) are enforced authoritatively by the
 * engine, which throws `PricingError`; the per-type checks are duplicated here
 * only so a form can highlight the offending field before submitting.
 *
 * Note what is deliberately absent: `unitPrice`. A validated price from the
 * client is still an untrusted price — the server must load it from the
 * catalogue. This schema validates the *measurements* a customer supplies.
 */

/**
 * Money and measurements cross the wire as strings, keeping the exact digits
 * the user typed. Numbers are accepted for convenience but a string is always
 * preferred.
 */
const decimalInput = z
  .union([z.string().trim().min(1, "Required"), z.number()])
  .refine((value) => parseDecimal(value) !== null, "Must be a valid number");

const lengthUnit = z.enum(LENGTH_UNITS);

export const discountInputSchema = z.strictObject({
  type: z.enum(DISCOUNT_TYPES),
  value: decimalInput,
});

export const taxInputSchema = z.strictObject({
  category: z.enum(TAX_CATEGORIES),
  rate: decimalInput.optional(),
  inclusive: z.boolean().optional(),
});

/** Fields each pricing type cannot be priced without. */
const REQUIRED_FIELDS = {
  FIXED: [],
  QUANTITY: [],
  AREA_SQFT: ["width", "height"],
  AREA_SQM: ["width", "height"],
  LENGTH: ["length"],
  PAGES: ["pages"],
  HOURS: ["hours"],
  CUSTOM: ["customUnits"],
} as const satisfies Record<(typeof PRICING_TYPES)[number], readonly string[]>;

export const priceLineInputSchema = z
  .strictObject({
    pricingType: z.enum(PRICING_TYPES),
    unitPrice: decimalInput,
    quantity: decimalInput,

    width: decimalInput.optional(),
    height: decimalInput.optional(),
    length: decimalInput.optional(),
    pages: decimalInput.optional(),
    hours: decimalInput.optional(),
    customUnits: decimalInput.optional(),

    dimensionUnit: lengthUnit.optional(),
    priceUnit: lengthUnit.optional(),

    discount: discountInputSchema.optional(),
    tax: taxInputSchema.optional(),
  })
  .superRefine((line, ctx) => {
    for (const field of REQUIRED_FIELDS[line.pricingType]) {
      if (line[field as keyof typeof line] === undefined) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `${field} is required for ${line.pricingType} pricing.`,
        });
      }
    }
  });

export const priceCartSchema = z
  .array(priceLineInputSchema)
  .min(1, "At least one line is required.");

/**
 * Parses untrusted input into engine input.
 *
 * The return type is the guarantee: if this compiles, the schema's output can
 * be handed to `calculatePriceLine` without adaptation.
 */
export function parsePriceLineInput(value: unknown): PriceLineInput {
  return priceLineInputSchema.parse(value);
}
