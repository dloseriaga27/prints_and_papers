"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import {
  changeProductPrice,
  createProduct,
  ProductNotFoundError,
  setProductActive,
  updateProduct,
} from "@/lib/catalog/service";
import { EffectiveDatingError } from "@/lib/effective";
import {
  priceChangeSchema,
  productDetailsSchema,
  productSchema,
} from "@/validations/product";

export type ProductFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  /**
   * Set on success. An empty object cannot mean "succeeded", because it is also
   * the initial state — a form keyed on emptiness would never show a result.
   */
  success?: string;
};

const DETAIL_FIELDS = [
  "sku",
  "name",
  "description",
  "categoryId",
  "productType",
  "pricingType",
  "taxCategory",
  "dimensionUnit",
  "priceUnit",
  "minimumCharge",
] as const;

function readDetails(formData: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = {};

  for (const field of DETAIL_FIELDS) {
    const value = formData.get(field);

    if (typeof value === "string" && value.trim() !== "") {
      raw[field] = value;
    }
  }

  // Unchecked checkboxes are simply absent from the payload.
  raw["trackInventory"] = formData.get("trackInventory") !== null;
  raw["isActive"] = formData.get("isActive") !== null;

  return raw;
}

export async function createProductAction(
  _previousState: ProductFormState,
  formData: FormData,
): Promise<ProductFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("products.create")) {
    return { error: "You do not have permission to add products." };
  }

  const raw = readDetails(formData);
  const price = formData.get("price");
  const cost = formData.get("cost");

  const parsed = productSchema.safeParse({
    ...raw,
    price: typeof price === "string" ? price : "",
    ...(typeof cost === "string" && cost.trim() !== "" ? { cost } : {}),
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  let created;

  try {
    created = await createProduct(parsed.data, user.id);
  } catch (error) {
    // Unique on sku.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: unknown }).code === "P2002"
    ) {
      return {
        error: "That SKU is already in use.",
        fieldErrors: { sku: ["Pick a different SKU."] },
      };
    }

    throw error;
  }

  revalidatePath("/products");
  redirect(`/products/${created.id}`);
}

export async function updateProductAction(
  productId: string,
  _previousState: ProductFormState,
  formData: FormData,
): Promise<ProductFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("products.update")) {
    return { error: "You do not have permission to edit products." };
  }

  const parsed = productDetailsSchema.safeParse(readDetails(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await updateProduct(productId, parsed.data, user.id);
  } catch (error) {
    if (error instanceof ProductNotFoundError) {
      return { error: "That product no longer exists." };
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: unknown }).code === "P2002"
    ) {
      return {
        error: "That SKU is already in use.",
        fieldErrors: { sku: ["Pick a different SKU."] },
      };
    }

    throw error;
  }

  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  redirect(`/products/${productId}`);
}

/**
 * Changes a price from a date.
 *
 * Requires `products.update`; the previous price is closed rather than edited,
 * so nothing already quoted or invoiced changes.
 */
export async function changePriceAction(
  productId: string,
  _previousState: ProductFormState,
  formData: FormData,
): Promise<ProductFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("products.update")) {
    return { error: "You do not have permission to change prices." };
  }

  const cost = formData.get("cost");
  const reason = formData.get("reason");

  const parsed = priceChangeSchema.safeParse({
    price: formData.get("price") ?? "",
    effectiveFrom: formData.get("effectiveFrom") ?? "",
    ...(typeof cost === "string" && cost.trim() !== "" ? { cost } : {}),
    ...(typeof reason === "string" && reason.trim() !== "" ? { reason } : {}),
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await changeProductPrice(productId, parsed.data, user.id);
  } catch (error) {
    if (error instanceof ProductNotFoundError) {
      return { error: "That product no longer exists." };
    }

    if (error instanceof EffectiveDatingError) {
      return {
        error: error.message,
        ...(error.field === undefined
          ? {}
          : { fieldErrors: { [error.field]: [error.message] } }),
      };
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: unknown }).code === "P2002"
    ) {
      return {
        error: "A price already starts on that date.",
        fieldErrors: { effectiveFrom: ["Pick a different start date."] },
      };
    }

    throw error;
  }

  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);

  return { success: "Price updated." };
}

export async function setProductActiveAction(
  _previousState: ProductFormState,
  formData: FormData,
): Promise<ProductFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("products.update")) {
    return { error: "You do not have permission to change products." };
  }

  const id = formData.get("id");
  const isActive = formData.get("isActive") === "true";

  if (typeof id !== "string" || id === "") {
    return { error: "That product is not valid." };
  }

  try {
    await setProductActive(id, isActive, user.id);
  } catch (error) {
    if (error instanceof ProductNotFoundError) {
      return { error: "That product no longer exists." };
    }

    throw error;
  }

  revalidatePath("/products");
  revalidatePath(`/products/${id}`);

  return {};
}
