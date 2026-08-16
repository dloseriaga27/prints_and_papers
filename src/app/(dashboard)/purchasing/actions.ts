"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import { InventoryError } from "@/lib/inventory/movements";
import { MaterialNotFoundError } from "@/lib/inventory/service";
import { PurchasingError } from "@/lib/purchasing/orders";
import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  markOrdered,
  PurchaseOrderNotFoundError,
  receivePurchaseOrder,
  SupplierNotFoundError,
  updatePurchaseOrder,
} from "@/lib/purchasing/service";
import {
  cancelOrderSchema,
  purchaseOrderSchema,
  receiptSchema,
} from "@/validations/purchase-order";

export type PurchasingFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: string;
};

/**
 * Reads the repeating line rows out of a form post.
 *
 * The form names them `items[0].materialId`, `items[0].quantity`, ... Rows whose
 * `keyField` is blank are dropped: the order form always renders an empty row so
 * a line can be added without a round trip.
 */
function readItems(
  formData: FormData,
  keyField: string,
): Record<string, string>[] {
  const rows = new Map<number, Record<string, string>>();

  for (const [key, value] of formData.entries()) {
    const match = /^items\[(\d+)]\.(\w+)$/.exec(key);

    if (match === null || typeof value !== "string") {
      continue;
    }

    const index = Number(match[1]);
    const field = match[2];

    if (field === undefined) {
      continue;
    }

    const row = rows.get(index) ?? {};

    row[field] = value;
    rows.set(index, row);
  }

  return [...rows.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, row]) => row)
    .filter((row) => (row[keyField] ?? "") !== "");
}

function readOrder(formData: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = {
    supplierId: formData.get("supplierId") ?? "",
    orderDate: formData.get("orderDate") ?? "",
    items: readItems(formData, "materialId"),
  };

  const expected = formData.get("expectedDate");
  const notes = formData.get("notes");

  if (typeof expected === "string" && expected.trim() !== "") {
    raw["expectedDate"] = expected;
  }

  if (typeof notes === "string" && notes.trim() !== "") {
    raw["notes"] = notes;
  }

  return raw;
}

/** Turns a domain error into something a form can show. */
function toFormState(error: unknown): PurchasingFormState | null {
  if (error instanceof PurchasingError) {
    return {
      error: error.message,
      ...(error.field === undefined
        ? {}
        : { fieldErrors: { [error.field]: [error.message] } }),
    };
  }

  // A receipt writes stock movements, so the ledger's errors surface here too.
  if (error instanceof InventoryError) {
    return { error: error.message };
  }

  if (error instanceof SupplierNotFoundError) {
    return { error: "That supplier no longer exists." };
  }

  if (error instanceof PurchaseOrderNotFoundError) {
    return { error: "That purchase order no longer exists." };
  }

  if (error instanceof MaterialNotFoundError) {
    return { error: "One of the materials on this order no longer exists." };
  }

  return null;
}

export async function createPurchaseOrderAction(
  _previousState: PurchasingFormState,
  formData: FormData,
): Promise<PurchasingFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("purchases.create")) {
    return { error: "You do not have permission to create purchase orders." };
  }

  const parsed = purchaseOrderSchema.safeParse(readOrder(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  let created;

  try {
    created = await createPurchaseOrder(parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/purchasing");
  redirect(`/purchasing/${created.id}`);
}

export async function updatePurchaseOrderAction(
  orderId: string,
  _previousState: PurchasingFormState,
  formData: FormData,
): Promise<PurchasingFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("purchases.create")) {
    return { error: "You do not have permission to edit purchase orders." };
  }

  const parsed = purchaseOrderSchema.safeParse(readOrder(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await updatePurchaseOrder(orderId, parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/purchasing");
  revalidatePath(`/purchasing/${orderId}`);
  redirect(`/purchasing/${orderId}`);
}

export async function markOrderedAction(
  orderId: string,
  _previousState: PurchasingFormState,
  _formData: FormData,
): Promise<PurchasingFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("purchases.create")) {
    return { error: "You do not have permission to send purchase orders." };
  }

  try {
    await markOrdered(orderId, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/purchasing");
  revalidatePath(`/purchasing/${orderId}`);

  return { success: "Marked as ordered." };
}

/**
 * Books a delivery in.
 *
 * Receiving is its own permission: it is the step that changes stock, and the
 * person unpacking the boxes is not necessarily the person allowed to commit
 * the shop to an order.
 */
export async function receiveOrderAction(
  orderId: string,
  _previousState: PurchasingFormState,
  formData: FormData,
): Promise<PurchasingFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("purchases.receive")) {
    return { error: "You do not have permission to receive stock." };
  }

  const lines = readItems(formData, "itemId").map((row) => ({
    itemId: row["itemId"] ?? "",
    quantity: row["quantity"] ?? "",
  }));

  const parsed = receiptSchema.safeParse({ lines });

  if (!parsed.success) {
    return {
      error: "Check the quantities.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  let result;

  try {
    result = await receivePurchaseOrder(orderId, parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/purchasing");
  revalidatePath(`/purchasing/${orderId}`);
  revalidatePath("/inventory");

  return {
    success:
      result.status === "RECEIVED"
        ? "Everything on this order has now been received, and stock has been updated."
        : `Stock received on ${result.lines} line${result.lines === 1 ? "" : "s"}.`,
  };
}

export async function cancelOrderAction(
  orderId: string,
  _previousState: PurchasingFormState,
  formData: FormData,
): Promise<PurchasingFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("purchases.create")) {
    return { error: "You do not have permission to cancel purchase orders." };
  }

  const parsed = cancelOrderSchema.safeParse({
    reason: formData.get("reason") ?? "",
  });

  if (!parsed.success) {
    return { error: "A reason is required to cancel a purchase order." };
  }

  try {
    await cancelPurchaseOrder(orderId, parsed.data.reason, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/purchasing");
  revalidatePath(`/purchasing/${orderId}`);

  return { success: "Purchase order cancelled." };
}
