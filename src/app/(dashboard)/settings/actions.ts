"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import { recordInvoiceRange, saveBusinessProfile } from "@/lib/business/profile";
import { EffectiveDatingError } from "@/lib/effective";
import { changeSalesDocument } from "@/lib/tax/configuration";
import { TaxError } from "@/lib/tax/errors";
import { changeTaxRate } from "@/lib/tax/rates";
import {
  businessProfileSchema,
  invoiceRangeSchema,
  percentageTaxRateChangeSchema,
  salesDocumentChangeSchema,
} from "@/validations/business";

export type SettingsFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: string;
};

/** Fields the form posts. Empty strings are normalised to "not supplied". */
const FORM_FIELDS = [
  "registeredName",
  "tradeName",
  "tin",
  "rdoCode",
  "addressLine1",
  "addressLine2",
  "barangay",
  "city",
  "province",
  "postalCode",
  "contactPhone",
  "contactEmail",
] as const;

export async function updateBusinessProfile(
  _previousState: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  // Authorization is re-checked here, not inherited from the page that rendered
  // the form: a Server Action is a public endpoint (CLAUDE.md — "Authorization
  // must be enforced on the server").
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("settings.manage")) {
    return { error: "You do not have permission to change business settings." };
  }

  const raw: Record<string, string | undefined> = {};

  for (const field of FORM_FIELDS) {
    const value = formData.get(field);

    if (typeof value === "string" && value.trim() !== "") {
      raw[field] = value;
    }
  }

  const parsed = businessProfileSchema.safeParse(raw);

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  await saveBusinessProfile(parsed.data, user.id);

  revalidatePath("/settings");

  return { success: "Business profile saved." };
}

/**
 * Changes the percentage tax rate from a given date.
 *
 * The rate in force is closed rather than edited, so past periods keep the rate
 * that applied to them.
 */
export async function changePercentageTaxRate(
  _previousState: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  // Changing a tax rate is a separate permission from editing the address.
  if (!user.permissions.has("tax.manage")) {
    return { error: "You do not have permission to change tax settings." };
  }

  const parsed = percentageTaxRateChangeSchema.safeParse({
    rate: formData.get("rate") ?? "",
    effectiveFrom: formData.get("effectiveFrom") ?? "",
    ...(typeof formData.get("legalBasis") === "string" &&
    formData.get("legalBasis") !== ""
      ? { legalBasis: formData.get("legalBasis") }
      : {}),
    ...(typeof formData.get("notes") === "string" && formData.get("notes") !== ""
      ? { notes: formData.get("notes") }
      : {}),
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await changeTaxRate(
      {
        kind: "PERCENTAGE_TAX",
        // Percentage tax is always charged on the seller's gross sales, never
        // on an invoice line — see `resolveLineTax`.
        basis: "GROSS_SALES",
        rate: String(parsed.data.rate),
        effectiveFrom: parsed.data.effectiveFrom,
        legalBasis: parsed.data.legalBasis,
        notes: parsed.data.notes,
      },
      user.id,
    );
  } catch (error) {
    // Both carry a message worth showing and, usually, the field to blame.
    if (error instanceof TaxError || error instanceof EffectiveDatingError) {
      return {
        error: error.message,
        ...(error.field === undefined
          ? {}
          : { fieldErrors: { [error.field]: [error.message] } }),
      };
    }

    // Unique on (kind, effectiveFrom): a rate already starts that day.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: unknown }).code === "P2002"
    ) {
      return {
        error: "A percentage tax rate already starts on that date.",
        fieldErrors: { effectiveFrom: ["Pick a different start date."] },
      };
    }

    throw error;
  }

  revalidatePath("/settings");

  return { success: "Percentage tax rate updated." };
}

/**
 * Switches which document the business issues to customers.
 *
 * Supersedes rather than edits, so a past period keeps the document that was
 * genuinely issued then and the series it was numbered from.
 */
export async function changeSalesDocumentAction(
  _previousState: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("tax.manage")) {
    return { error: "You do not have permission to change tax settings." };
  }

  const notes = formData.get("notes");

  const parsed = salesDocumentChangeSchema.safeParse({
    salesDocument: formData.get("salesDocument") ?? "",
    effectiveFrom: formData.get("effectiveFrom") ?? "",
    ...(typeof notes === "string" && notes.trim() !== "" ? { notes } : {}),
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await changeSalesDocument(
      {
        salesDocument: parsed.data.salesDocument,
        effectiveFrom: parsed.data.effectiveFrom,
        notes: parsed.data.notes,
      },
      user.id,
    );
  } catch (error) {
    if (error instanceof TaxError || error instanceof EffectiveDatingError) {
      return {
        error: error.message,
        ...(error.field === undefined
          ? {}
          : { fieldErrors: { [error.field]: [error.message] } }),
      };
    }

    // Unique on effectiveFrom: a configuration already starts that day.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: unknown }).code === "P2002"
    ) {
      return {
        error: "A configuration already starts on that date.",
        fieldErrors: { effectiveFrom: ["Pick a different start date."] },
      };
    }

    throw error;
  }

  revalidatePath("/settings");
  revalidatePath("/dashboard");

  return {
    success:
      parsed.data.salesDocument === "SALES_INVOICE"
        ? "Sales invoices will be issued from that date. Record the Authority to Print range before issuing one."
        : "Acknowledgement receipts will be issued from that date.",
  };
}

/**
 * Records the Authority to Print serial range for invoice booklets.
 *
 * Until this exists, issuing an invoice number deliberately fails rather than
 * inventing a serial that is not on the printed booklet.
 */
export async function updateInvoiceRange(
  _previousState: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("settings.manage")) {
    return { error: "You do not have permission to change document numbering." };
  }

  const issuedAt = formData.get("atpIssuedAt");

  const parsed = invoiceRangeSchema.safeParse({
    atpNumber: formData.get("atpNumber") ?? "",
    rangeStart: formData.get("rangeStart") ?? "",
    rangeEnd: formData.get("rangeEnd") ?? "",
    ...(typeof issuedAt === "string" && issuedAt !== ""
      ? { atpIssuedAt: issuedAt }
      : {}),
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const { nextNumber } = await recordInvoiceRange(parsed.data, user.id);

  revalidatePath("/settings");

  return {
    success: `Authority to Print recorded. The next invoice will use serial ${nextNumber}.`,
  };
}
