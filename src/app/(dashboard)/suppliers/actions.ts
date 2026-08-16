"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import {
  createSupplier,
  SupplierNotFoundError,
  updateSupplier,
} from "@/lib/purchasing/service";
import { supplierSchema } from "@/validations/supplier";

export type SupplierFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

const FIELDS = [
  "companyName",
  "contactPerson",
  "email",
  "phone",
  "addressLine1",
  "addressLine2",
  "barangay",
  "city",
  "province",
  "postalCode",
  "tin",
  "notes",
] as const;

function read(formData: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = {};

  for (const field of FIELDS) {
    const value = formData.get(field);

    if (typeof value === "string" && value.trim() !== "") {
      raw[field] = value;
    }
  }

  raw["isActive"] = formData.get("isActive") !== null;

  return raw;
}

function toFormState(error: unknown): SupplierFormState | null {
  if (error instanceof SupplierNotFoundError) {
    return { error: "That supplier no longer exists." };
  }

  return null;
}

export async function createSupplierAction(
  _previousState: SupplierFormState,
  formData: FormData,
): Promise<SupplierFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("purchases.create")) {
    return { error: "You do not have permission to add suppliers." };
  }

  const parsed = supplierSchema.safeParse(read(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  let created;

  try {
    created = await createSupplier(parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/suppliers");
  redirect(`/suppliers/${created.id}`);
}

export async function updateSupplierAction(
  supplierId: string,
  _previousState: SupplierFormState,
  formData: FormData,
): Promise<SupplierFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("purchases.create")) {
    return { error: "You do not have permission to edit suppliers." };
  }

  const parsed = supplierSchema.safeParse(read(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await updateSupplier(supplierId, parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/suppliers");
  revalidatePath(`/suppliers/${supplierId}`);
  redirect(`/suppliers/${supplierId}`);
}
