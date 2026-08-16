"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import { InventoryError } from "@/lib/inventory/movements";
import {
  createMaterial,
  MaterialNotFoundError,
  recordMovementStandalone,
  reverseMovement,
  updateMaterial,
} from "@/lib/inventory/service";
import {
  materialDetailsSchema,
  materialSchema,
  movementSchema,
  reversalSchema,
} from "@/validations/material";

export type InventoryFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: string;
};

const MATERIAL_FIELDS = [
  "sku",
  "name",
  "description",
  "category",
  "unit",
  "costPerUnit",
  "reorderLevel",
] as const;

function readMaterial(formData: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = {};

  for (const field of MATERIAL_FIELDS) {
    const value = formData.get(field);

    if (typeof value === "string" && value.trim() !== "") {
      raw[field] = value;
    }
  }

  raw["isActive"] = formData.get("isActive") !== null;

  return raw;
}

/** Turns a domain error into something the form can show against a field. */
function toFormState(error: unknown): InventoryFormState | null {
  if (error instanceof InventoryError) {
    return {
      error: error.message,
      ...(error.field === undefined
        ? {}
        : { fieldErrors: { [error.field]: [error.message] } }),
    };
  }

  if (error instanceof MaterialNotFoundError) {
    return { error: "That material no longer exists." };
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

  return null;
}

export async function createMaterialAction(
  _previousState: InventoryFormState,
  formData: FormData,
): Promise<InventoryFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("inventory.adjust")) {
    return { error: "You do not have permission to add materials." };
  }

  const opening = formData.get("openingStock");

  const parsed = materialSchema.safeParse({
    ...readMaterial(formData),
    ...(typeof opening === "string" && opening.trim() !== ""
      ? { openingStock: opening }
      : {}),
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const { openingStock, ...details } = parsed.data;

  let created;

  try {
    created = await createMaterial(
      {
        ...details,
        costPerUnit: String(details.costPerUnit),
        reorderLevel: String(details.reorderLevel),
        ...(openingStock === undefined
          ? {}
          : { openingStock: String(openingStock) }),
      },
      user.id,
    );
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/inventory");
  redirect(`/inventory/${created.id}`);
}

export async function updateMaterialAction(
  materialId: string,
  _previousState: InventoryFormState,
  formData: FormData,
): Promise<InventoryFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("inventory.adjust")) {
    return { error: "You do not have permission to edit materials." };
  }

  const parsed = materialDetailsSchema.safeParse(readMaterial(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await updateMaterial(
      materialId,
      {
        ...parsed.data,
        costPerUnit: String(parsed.data.costPerUnit),
        reorderLevel: String(parsed.data.reorderLevel),
      },
      user.id,
    );
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/inventory");
  revalidatePath(`/inventory/${materialId}`);
  redirect(`/inventory/${materialId}`);
}

/**
 * Records a stock movement.
 *
 * Receiving stock and consuming it are different permissions: `inventory.receive`
 * covers what comes in, `inventory.adjust` covers anything that reduces the
 * count, because that is the direction worth controlling.
 */
export async function recordMovementAction(
  materialId: string,
  _previousState: InventoryFormState,
  formData: FormData,
): Promise<InventoryFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  const cost = formData.get("unitCost");
  const reason = formData.get("reason");
  const direction = formData.get("direction");

  const parsed = movementSchema.safeParse({
    type: formData.get("type") ?? "",
    amount: formData.get("amount") ?? "",
    ...(typeof direction === "string" && direction !== ""
      ? { direction }
      : {}),
    ...(typeof cost === "string" && cost.trim() !== "" ? { unitCost: cost } : {}),
    ...(typeof reason === "string" && reason.trim() !== "" ? { reason } : {}),
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const inbound =
    parsed.data.type === "PURCHASE" ||
    parsed.data.type === "RETURN" ||
    parsed.data.type === "TRANSFER_IN" ||
    (parsed.data.type === "ADJUSTMENT" && parsed.data.direction === "in");

  const needed = inbound ? "inventory.receive" : "inventory.adjust";

  if (!user.permissions.has(needed)) {
    return {
      error: inbound
        ? "You do not have permission to receive stock."
        : "You do not have permission to remove stock.",
    };
  }

  try {
    await recordMovementStandalone(
      {
        materialId,
        type: parsed.data.type,
        amount: String(parsed.data.amount),
        ...(parsed.data.direction === undefined
          ? {}
          : { direction: parsed.data.direction }),
        ...(parsed.data.unitCost === undefined
          ? {}
          : { unitCost: String(parsed.data.unitCost) }),
        reason: parsed.data.reason,
      },
      user.id,
    );
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/inventory");
  revalidatePath(`/inventory/${materialId}`);

  return { success: "Stock movement recorded." };
}

export async function reverseMovementAction(
  materialId: string,
  _previousState: InventoryFormState,
  formData: FormData,
): Promise<InventoryFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("inventory.adjust")) {
    return { error: "You do not have permission to reverse a movement." };
  }

  const parsed = reversalSchema.safeParse({
    movementId: formData.get("movementId"),
    reason: formData.get("reason") ?? "",
  });

  if (!parsed.success) {
    return { error: "A reason is required to reverse a movement." };
  }

  try {
    await reverseMovement(parsed.data.movementId, parsed.data.reason, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/inventory");
  revalidatePath(`/inventory/${materialId}`);

  return { success: "Movement reversed." };
}
