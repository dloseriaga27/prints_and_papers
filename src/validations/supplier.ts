import { z } from "zod";

import { parseTin } from "@/lib/tax/tin";

/**
 * Boundary validation for suppliers.
 *
 * A supplier is always an organisation, so unlike a customer there is no
 * per-type name rule: the company name is simply required. The database backs
 * that up with a CHECK that it is not blank.
 */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

export const supplierSchema = z.strictObject({
  companyName: z
    .string()
    .trim()
    .min(1, "A company name is required")
    .max(200),
  contactPerson: optionalText(150),

  email: z
    .union([z.literal(""), z.email("Enter a valid email address")])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  phone: optionalText(40),

  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  barangay: optionalText(120),
  city: optionalText(120),
  province: optionalText(120),
  postalCode: z
    .union([
      z.literal(""),
      z
        .string()
        .trim()
        .regex(/^\d{4}$/, "A Philippine postal code has four digits"),
    ])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),

  /** Kept because the shop's own purchase records carry the supplier's TIN. */
  tin: z
    .union([
      z.literal(""),
      z
        .string()
        .trim()
        .refine((value) => {
          try {
            parseTin(value);
            return true;
          } catch {
            return false;
          }
        }, "Enter 9 digits, optionally with a branch code"),
    ])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),

  notes: optionalText(2000),
  isActive: z.coerce.boolean<boolean>().default(true),
});

export type SupplierInput = z.infer<typeof supplierSchema>;
