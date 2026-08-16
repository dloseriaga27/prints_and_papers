import { z } from "zod";

import { parseTin } from "@/lib/tax/tin";

/**
 * Boundary validation for customers.
 *
 * The rule worth noting is the per-type name requirement: a BUSINESS needs a
 * company name, a person needs a name. The database has a CHECK that at least
 * one name column is filled, but that constraint cannot tell a cashier *which*
 * box to fill — this can.
 */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

export const CUSTOMER_TYPES = [
  "INDIVIDUAL",
  "BUSINESS",
  "GOVERNMENT",
  "WALK_IN",
  "ONLINE",
  "MARKETPLACE",
] as const;

export const CUSTOMER_STATUSES = ["ACTIVE", "INACTIVE", "ARCHIVED"] as const;

/** Types that must carry a company name. */
const ORGANISATION_TYPES = new Set<string>([
  "BUSINESS",
  "GOVERNMENT",
  "MARKETPLACE",
]);

export const customerSchema = z
  .strictObject({
    type: z.enum(CUSTOMER_TYPES),

    firstName: optionalText(100),
    lastName: optionalText(100),
    companyName: optionalText(200),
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

    /** Only meaningful for a customer that needs an invoice in its own name. */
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
    status: z.enum(CUSTOMER_STATUSES).default("ACTIVE"),
  })
  .superRefine((customer, ctx) => {
    const hasCompany = customer.companyName !== undefined;
    const hasPerson =
      customer.firstName !== undefined || customer.lastName !== undefined;

    if (ORGANISATION_TYPES.has(customer.type) && !hasCompany) {
      ctx.addIssue({
        code: "custom",
        path: ["companyName"],
        message: `A ${customer.type.toLowerCase()} customer needs a company name.`,
      });

      return;
    }

    if (!ORGANISATION_TYPES.has(customer.type) && !hasPerson && !hasCompany) {
      ctx.addIssue({
        code: "custom",
        path: ["firstName"],
        message: "Enter at least a first or last name.",
      });
    }
  });

export type CustomerInput = z.infer<typeof customerSchema>;

/** Status-only change, used by the archive/restore buttons. */
export const customerStatusSchema = z.strictObject({
  id: z.uuid("Not a customer id"),
  status: z.enum(CUSTOMER_STATUSES),
});

export type CustomerStatusInput = z.infer<typeof customerStatusSchema>;
