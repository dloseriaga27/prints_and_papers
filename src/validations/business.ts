import { z } from "zod";

import { parseDecimal } from "@/lib/money";
import { parseTin } from "@/lib/tax/tin";

/**
 * Boundary validation for business and tax configuration (Phase 3).
 *
 * Shape only — the rules that make a configuration *coherent over time*
 * (non-overlapping effective ranges, superseding rather than editing) live in
 * the service layer, because they depend on what is already stored.
 */

/** A calendar date as `YYYY-MM-DD`, parsed to UTC midnight to match `@db.Date`. */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .refine((value) => {
    // `new Date("2026-02-30T00:00:00.000Z")` is an Invalid Date, and calling
    // toISOString() on one throws — so check before comparing. The round-trip
    // also catches a date that silently rolls over.
    const parsed = new Date(`${value}T00:00:00.000Z`);

    return (
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }, "Not a real calendar date")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const decimalInput = z
  .union([z.string().trim().min(1, "Required"), z.number()])
  .refine((value) => parseDecimal(value) !== null, "Must be a valid number");

const optionalText = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((value) => (value === "" ? undefined : value));

export const businessProfileSchema = z.strictObject({
  registeredName: z.string().trim().min(1, "The registered name is required").max(200),
  tradeName: optionalText,
  /** Accepts `669891847`, `669-891-847` or `669-891-847-00000`. */
  tin: z
    .string()
    .trim()
    .min(1, "The TIN is required")
    .refine((value) => {
      try {
        parseTin(value);
        return true;
      } catch {
        return false;
      }
    }, "Enter 9 digits, optionally with a branch code"),
  rdoCode: z
    .string()
    .trim()
    .regex(/^[0-9]{2,3}[A-Za-z]?$/, "An RDO code looks like 045")
    .optional()
    .transform((value) => (value === "" ? undefined : value?.toUpperCase())),

  addressLine1: z.string().trim().min(1, "The street address is required").max(200),
  addressLine2: optionalText,
  barangay: optionalText,
  city: z.string().trim().min(1, "The city or municipality is required").max(120),
  province: optionalText,
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "A Philippine postal code has four digits")
    .optional()
    .transform((value) => (value === "" ? undefined : value)),

  contactPhone: optionalText,
  contactEmail: z
    .union([z.literal(""), z.email("Enter a valid email address")])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
});

export type BusinessProfileInput = z.infer<typeof businessProfileSchema>;

export const taxConfigurationSchema = z
  .strictObject({
    registrationType: z.enum(["VAT", "NON_VAT_PERCENTAGE", "VAT_EXEMPT"]),
    taxpayerType: z
      .enum(["SOLE_PROPRIETORSHIP", "PARTNERSHIP", "CORPORATION", "COOPERATIVE"])
      .optional(),
    incomeTaxRegime: z
      .enum(["GRADUATED", "EIGHT_PERCENT_GROSS", "CORPORATE"])
      .optional(),
    accountingPeriod: z.enum(["CALENDAR", "FISCAL"]).default("CALENDAR"),
    fiscalYearStartMonth: z.number().int().min(1).max(12).default(1),
    invoiceAuthorisation: z
      .enum(["MANUAL_ATP", "LOOSE_LEAF", "CAS", "POS"])
      .optional(),
    invoiceNotice: z.string().trim().max(200).optional(),
    invoiceThreshold: decimalInput.optional(),
    effectiveFrom: isoDate,
    notes: z.string().trim().max(1000).optional(),
  })
  .superRefine((config, ctx) => {
    if (config.accountingPeriod === "CALENDAR" && config.fiscalYearStartMonth !== 1) {
      ctx.addIssue({
        code: "custom",
        path: ["fiscalYearStartMonth"],
        message: "A calendar accounting period always starts in January.",
      });
    }
  });

export type TaxConfigurationInput = z.infer<typeof taxConfigurationSchema>;

export const taxRateSchema = z
  .strictObject({
    kind: z.enum(["PERCENTAGE_TAX", "VAT", "WITHHOLDING_EXPANDED"]),
    basis: z.enum(["GROSS_SALES", "INVOICE_LINE"]),
    rate: decimalInput,
    effectiveFrom: isoDate,
    effectiveTo: isoDate.optional(),
    legalBasis: optionalText,
    notes: z.string().trim().max(1000).optional(),
  })
  .superRefine((rate, ctx) => {
    const parsed = parseDecimal(rate.rate);

    if (parsed !== null && (parsed.isNegative() || parsed.gt(100))) {
      ctx.addIssue({
        code: "custom",
        path: ["rate"],
        message: "A rate is a percentage between 0 and 100.",
      });
    }

    // The basis is not cosmetic: it decides whether the rate reaches a customer's
    // invoice or only the quarterly return.
    if (rate.kind === "PERCENTAGE_TAX" && rate.basis !== "GROSS_SALES") {
      ctx.addIssue({
        code: "custom",
        path: ["basis"],
        message:
          "Percentage tax is charged on the seller's gross sales, never on an invoice line.",
      });
    }

    if (rate.kind === "VAT" && rate.basis !== "INVOICE_LINE") {
      ctx.addIssue({
        code: "custom",
        path: ["basis"],
        message: "VAT is charged per invoice line.",
      });
    }

    if (
      rate.effectiveTo !== undefined &&
      rate.effectiveTo.getTime() <= rate.effectiveFrom.getTime()
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["effectiveTo"],
        message: "The end date must be later than the start date.",
      });
    }
  });

export type TaxRateInput = z.infer<typeof taxRateSchema>;

/**
 * Changing the percentage tax rate from Settings.
 *
 * Narrower than `taxRateSchema` on purpose: the kind and basis are fixed by the
 * screen, so the only decisions are the new rate and the day it starts.
 */
export const percentageTaxRateChangeSchema = z
  .strictObject({
    rate: decimalInput,
    effectiveFrom: isoDate,
    legalBasis: optionalText,
    notes: z.string().trim().max(1000).optional(),
  })
  .superRefine((change, ctx) => {
    const parsed = parseDecimal(change.rate);

    if (parsed !== null && (parsed.isNegative() || parsed.gt(100))) {
      ctx.addIssue({
        code: "custom",
        path: ["rate"],
        message: "A rate is a percentage between 0 and 100.",
      });
    }
  });

export type PercentageTaxRateChangeInput = z.infer<
  typeof percentageTaxRateChangeSchema
>;

export const SALES_DOCUMENT_TYPES = [
  "SALES_INVOICE",
  "ACKNOWLEDGEMENT_RECEIPT",
] as const;

/**
 * Switching which document the business issues to customers.
 *
 * Effective-dated like a rate change, because it is one: the day the shop
 * starts issuing BIR sales invoices is the day its records must start saying
 * so, and everything before it must keep saying what it actually issued.
 */
export const salesDocumentChangeSchema = z.strictObject({
  salesDocument: z.enum(SALES_DOCUMENT_TYPES),
  effectiveFrom: isoDate,
  notes: z.string().trim().max(1000).optional(),
});

export type SalesDocumentChangeInput = z.infer<typeof salesDocumentChangeSchema>;

/**
 * Recording an Authority to Print booklet range for sales invoices.
 *
 * The ATP number is required: a range without the authority it came from cannot
 * be justified to an examiner.
 */
export const invoiceRangeSchema = z
  .strictObject({
    atpNumber: z.string().trim().min(1, "The ATP number is required").max(60),
    atpIssuedAt: isoDate.optional(),
    rangeStart: z.coerce
      .number<number>()
      .int("Enter a whole number")
      .min(1, "Serials start at 1"),
    rangeEnd: z.coerce
      .number<number>()
      .int("Enter a whole number")
      .min(1, "Serials start at 1"),
  })
  .superRefine((range, ctx) => {
    if (range.rangeEnd < range.rangeStart) {
      ctx.addIssue({
        code: "custom",
        path: ["rangeEnd"],
        message: "The last serial cannot be before the first.",
      });
    }
  });

export type InvoiceRangeInput = z.infer<typeof invoiceRangeSchema>;

export const documentSequenceSchema = z
  .strictObject({
    documentType: z.enum([
      "SALES_INVOICE",
      "QUOTE",
      "ORDER",
      "PAYMENT_RECEIPT",
      "PURCHASE_ORDER",
      "CREDIT_NOTE",
    ]),
    prefix: z
      .string()
      .trim()
      .max(12)
      .regex(/^[A-Za-z0-9-]*$/, "Use letters, numbers and dashes only")
      .default(""),
    padding: z.number().int().min(1).max(12).default(6),
    nextNumber: z.number().int().min(1).default(1),
    atpNumber: optionalText,
    atpIssuedAt: isoDate.optional(),
    rangeStart: z.number().int().min(1).optional(),
    rangeEnd: z.number().int().min(1).optional(),
  })
  .superRefine((sequence, ctx) => {
    const hasStart = sequence.rangeStart !== undefined;
    const hasEnd = sequence.rangeEnd !== undefined;

    if (hasStart !== hasEnd) {
      ctx.addIssue({
        code: "custom",
        path: [hasStart ? "rangeEnd" : "rangeStart"],
        message: "An authorised range needs both a start and an end.",
      });

      return;
    }

    if (
      sequence.rangeStart !== undefined &&
      sequence.rangeEnd !== undefined &&
      sequence.rangeEnd < sequence.rangeStart
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["rangeEnd"],
        message: "The end of the range cannot be before its start.",
      });
    }
  });

export type DocumentSequenceInput = z.infer<typeof documentSequenceSchema>;
