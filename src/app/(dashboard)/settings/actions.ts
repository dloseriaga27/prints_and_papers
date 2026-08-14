"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import { saveBusinessProfile } from "@/lib/business/profile";
import { TaxError } from "@/lib/tax/errors";
import { changeTaxRate } from "@/lib/tax/rates";
import {
  businessProfileSchema,
  percentageTaxRateChangeSchema,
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
