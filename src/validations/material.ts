import { z } from "zod";

import { parseDecimal } from "@/lib/money";

/**
 * Boundary validation for materials and stock movements.
 *
 * Note what the movement schema does *not* accept: a signed quantity. The
 * caller states a positive amount and a type, and the ledger decides the sign
 * (`signedQuantity`). A form that could post `-5` as a purchase would defeat
 * the whole convention.
 */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

const quantity = z
  .union([z.string().trim().min(1), z.number()])
  .refine((value) => {
    const parsed = parseDecimal(value);

    return parsed !== null && !parsed.isNegative();
  }, "Enter a number that is not negative");

export const MATERIAL_UNITS = [
  "PIECE",
  "SHEET",
  "ROLL",
  "METER",
  "SQUARE_METER",
  "SQUARE_FOOT",
  "LITER",
  "KILOGRAM",
  "BOX",
] as const;

export const materialSchema = z.strictObject({
  sku: z
    .string()
    .trim()
    .min(1, "A SKU is required")
    .max(40)
    .regex(/^[A-Za-z0-9._-]+$/, "Use letters, numbers, dots and dashes only")
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().min(1, "A name is required").max(200),
  description: optionalText(2000),
  category: optionalText(120),
  unit: z.enum(MATERIAL_UNITS),
  costPerUnit: quantity,
  reorderLevel: quantity.default("0"),
  isActive: z.coerce.boolean<boolean>().default(true),
  /** Only used when creating; recorded as an INITIAL_STOCK movement. */
  openingStock: z
    .union([z.literal(""), quantity])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
});

export type MaterialInput = z.infer<typeof materialSchema>;

/** Editing a material never moves stock — that is what movements are for. */
export const materialDetailsSchema = materialSchema.omit({
  openingStock: true,
});

export const MOVEMENT_TYPES = [
  "PURCHASE",
  "RETURN",
  "TRANSFER_IN",
  "PRODUCTION_USAGE",
  "DAMAGE",
  "WASTAGE",
  "TRANSFER_OUT",
  "ADJUSTMENT",
] as const;

const REASON_REQUIRED = new Set<string>(["ADJUSTMENT", "DAMAGE", "WASTAGE"]);

export const movementSchema = z
  .strictObject({
    type: z.enum(MOVEMENT_TYPES),
    /** Always positive. The type decides whether stock goes up or down. */
    amount: quantity.refine((value) => {
      const parsed = parseDecimal(value);

      return parsed !== null && parsed.greaterThan(0);
    }, "Enter an amount greater than zero"),
    direction: z.enum(["in", "out"]).optional(),
    unitCost: z
      .union([z.literal(""), quantity])
      .optional()
      .transform((value) => (value === "" ? undefined : value)),
    reason: optionalText(300),
  })
  .superRefine((movement, ctx) => {
    if (movement.type === "ADJUSTMENT" && movement.direction === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["direction"],
        message: "Say whether this adds or removes stock.",
      });
    }

    if (REASON_REQUIRED.has(movement.type) && movement.reason === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "A reason is required so the ledger explains itself.",
      });
    }
  });

export type MovementInput = z.infer<typeof movementSchema>;

export const reversalSchema = z.strictObject({
  movementId: z.uuid("Not a movement"),
  reason: z.string().trim().min(1, "Say why this is being reversed").max(300),
});
