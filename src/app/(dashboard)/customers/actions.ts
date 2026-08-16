"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import {
  createCustomer,
  CustomerNotFoundError,
  setCustomerStatus,
  updateCustomer,
} from "@/lib/customers/service";
import { customerSchema, customerStatusSchema } from "@/validations/customer";

export type CustomerFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

const FORM_FIELDS = [
  "type",
  "firstName",
  "lastName",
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
  "status",
] as const;

function readForm(formData: FormData): Record<string, string> {
  const raw: Record<string, string> = {};

  for (const field of FORM_FIELDS) {
    const value = formData.get(field);

    if (typeof value === "string" && value.trim() !== "") {
      raw[field] = value;
    }
  }

  return raw;
}

/**
 * Creates a customer.
 *
 * On success this redirects, which throws NEXT_REDIRECT — so it must be called
 * outside the try/catch that handles validation failures.
 */
export async function createCustomerAction(
  _previousState: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("customers.create")) {
    return { error: "You do not have permission to add customers." };
  }

  const parsed = customerSchema.safeParse(readForm(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const created = await createCustomer(parsed.data, user.id);

  revalidatePath("/customers");
  redirect(`/customers/${created.id}`);
}

export async function updateCustomerAction(
  customerId: string,
  _previousState: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("customers.update")) {
    return { error: "You do not have permission to edit customers." };
  }

  const parsed = customerSchema.safeParse(readForm(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await updateCustomer(customerId, parsed.data, user.id);
  } catch (error) {
    if (error instanceof CustomerNotFoundError) {
      return { error: "That customer no longer exists." };
    }

    throw error;
  }

  revalidatePath("/customers");
  revalidatePath(`/customers/${customerId}`);
  redirect(`/customers/${customerId}`);
}

/**
 * Archives, deactivates or restores a customer.
 *
 * Customers are never deleted — orders and invoices reference them.
 */
export async function setCustomerStatusAction(
  _previousState: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("customers.update")) {
    return { error: "You do not have permission to change a customer." };
  }

  const parsed = customerStatusSchema.safeParse({
    id: formData.get("id"),
    status: formData.get("status"),
  });

  if (!parsed.success) {
    return { error: "That status change is not valid." };
  }

  try {
    await setCustomerStatus(parsed.data, user.id);
  } catch (error) {
    if (error instanceof CustomerNotFoundError) {
      return { error: "That customer no longer exists." };
    }

    throw error;
  }

  revalidatePath("/customers");
  revalidatePath(`/customers/${parsed.data.id}`);

  return {};
}
