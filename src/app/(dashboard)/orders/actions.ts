"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import { PricingError, QuoteError } from "@/lib/catalog/quote";
import {
  changeOrderStatus,
  createOrder,
  CustomerNotFoundError,
  OrderNotFoundError,
  resumeOrder,
  updateOrder,
  updateSchedule,
} from "@/lib/orders/service";
import { OrderError } from "@/lib/orders/status";
import {
  orderScheduleSchema,
  orderSchema,
  orderStatusChangeSchema,
} from "@/validations/order";

export type OrderFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: string;
  /**
   * The status a successful change applied.
   *
   * The status controls need to tell "this state is left over from the last
   * move" from "this state is the answer to what I just asked", and a success
   * message alone cannot say which.
   */
  appliedStatus?: string;
};

/**
 * Reads the repeating line rows out of a form post.
 *
 * Named `items[0].productId`, `items[0].quantity`, ... Rows with no product
 * chosen are dropped: the form always renders a blank row so a line can be
 * added without a round trip.
 */
function readItems(formData: FormData): Record<string, string>[] {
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

  return (
    [...rows.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, row]) => row)
      .filter((row) => (row["productId"] ?? "") !== "")
      // Blank optional fields are *absent*, not empty strings. A select showing
      // "None" posts "", and an empty string is not a valid discount type — the
      // schema would reject the line rather than read it as "no discount".
      // `quantity` is kept even when blank so the error lands on that field.
      .map((row) =>
        Object.fromEntries(
          Object.entries(row).filter(
            ([key, value]) =>
              value !== "" || key === "quantity" || key === "productId",
          ),
        ),
      )
  );
}

function readOrder(formData: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = {
    customerId: formData.get("customerId") ?? "",
    items: readItems(formData),
  };

  for (const field of ["source", "priority", "dueDate", "assignedToId", "notes"]) {
    const value = formData.get(field);

    if (typeof value === "string" && value.trim() !== "") {
      raw[field] = value;
    }
  }

  return raw;
}

/** Turns a domain error into something a form can show. */
function toFormState(error: unknown): OrderFormState | null {
  if (error instanceof OrderError) {
    return {
      error: error.message,
      ...(error.field === undefined
        ? {}
        : { fieldErrors: { [error.field]: [error.message] } }),
    };
  }

  // Pricing and quoting failures reach the form because they are the honest
  // answer to "why could this order not be priced" — a missing measurement, an
  // inactive product, a product with no price in force.
  if (error instanceof QuoteError || error instanceof PricingError) {
    return { error: error.message, fieldErrors: { items: [error.message] } };
  }

  if (error instanceof CustomerNotFoundError) {
    return { error: "That customer no longer exists." };
  }

  if (error instanceof OrderNotFoundError) {
    return { error: "That order no longer exists." };
  }

  return null;
}

export async function createOrderAction(
  _previousState: OrderFormState,
  formData: FormData,
): Promise<OrderFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("orders.create")) {
    return { error: "You do not have permission to create orders." };
  }

  const parsed = orderSchema.safeParse(readOrder(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  let created;

  try {
    created = await createOrder(parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/orders");
  redirect(`/orders/${created.id}`);
}

export async function updateOrderAction(
  orderId: string,
  _previousState: OrderFormState,
  formData: FormData,
): Promise<OrderFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("orders.update")) {
    return { error: "You do not have permission to edit orders." };
  }

  const parsed = orderSchema.safeParse(readOrder(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await updateOrder(orderId, parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  redirect(`/orders/${orderId}`);
}

/**
 * Moves an order to a new status, or lifts a hold.
 *
 * Both go through one action so the status card has one answer to show. Split
 * across two, the older of the two would keep shadowing the newer — a stale
 * "Status updated." sitting on top of the "Hold lifted." that just happened.
 *
 * Cancellation is a separate permission from an ordinary production move: it
 * ends the job and the money that goes with it, which is not the same decision
 * as marking a print finished.
 */
export async function changeStatusAction(
  orderId: string,
  _previousState: OrderFormState,
  formData: FormData,
): Promise<OrderFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (formData.get("intent") === "resume") {
    if (!user.permissions.has("orders.update")) {
      return { error: "You do not have permission to change order status." };
    }

    try {
      await resumeOrder(orderId, user.id);
    } catch (error) {
      const state = toFormState(error);

      if (state !== null) {
        return state;
      }

      throw error;
    }

    revalidatePath("/orders");
    revalidatePath("/orders/board");
    revalidatePath(`/orders/${orderId}`);

    return { success: "Hold lifted.", appliedStatus: "RESUMED" };
  }

  const parsed = orderStatusChangeSchema.safeParse({
    status: formData.get("status") ?? "",
    reason: formData.get("reason") ?? "",
  });

  if (!parsed.success) {
    return { error: "That is not a status this system knows about." };
  }

  const needed =
    parsed.data.status === "CANCELLED" ? "orders.cancel" : "orders.update";

  if (!user.permissions.has(needed)) {
    return {
      error:
        parsed.data.status === "CANCELLED"
          ? "You do not have permission to cancel orders."
          : "You do not have permission to change order status.",
    };
  }

  try {
    await changeOrderStatus(
      orderId,
      { status: parsed.data.status, reason: parsed.data.reason },
      user.id,
    );
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/orders");
  revalidatePath("/orders/board");
  revalidatePath(`/orders/${orderId}`);

  return { success: "Status updated.", appliedStatus: parsed.data.status };
}

export async function updateScheduleAction(
  orderId: string,
  _previousState: OrderFormState,
  formData: FormData,
): Promise<OrderFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("orders.update")) {
    return { error: "You do not have permission to schedule orders." };
  }

  const dueDate = formData.get("dueDate");
  const assignedToId = formData.get("assignedToId");

  const parsed = orderScheduleSchema.safeParse({
    priority: formData.get("priority") ?? "NORMAL",
    ...(typeof dueDate === "string" ? { dueDate } : {}),
    ...(typeof assignedToId === "string" ? { assignedToId } : {}),
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await updateSchedule(orderId, parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/orders");
  revalidatePath("/orders/board");
  revalidatePath(`/orders/${orderId}`);

  return { success: "Schedule updated." };
}
