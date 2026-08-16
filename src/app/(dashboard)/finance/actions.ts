"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import { DocumentNumberError } from "@/lib/documents/numbering";
import {
  createExpense,
  ExpenseNotFoundError,
  OrderNotFoundError,
  PaymentNotFoundError,
  processRefund,
  recordPayment,
  updateExpense,
  voidPayment,
} from "@/lib/finance/service";
import { FinanceError } from "@/lib/finance/settlement";
import {
  expenseSchema,
  paymentSchema,
  refundSchema,
  voidPaymentSchema,
} from "@/validations/finance";

export type FinanceFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: string;
};

/** Turns a domain error into something a form can show. */
function toFormState(error: unknown): FinanceFormState | null {
  if (error instanceof FinanceError) {
    return {
      error: error.message,
      ...(error.field === undefined
        ? {}
        : { fieldErrors: { [error.field]: [error.message] } }),
    };
  }

  if (error instanceof DocumentNumberError) {
    return { error: error.message };
  }

  if (error instanceof OrderNotFoundError) {
    return { error: "That order no longer exists." };
  }

  if (error instanceof PaymentNotFoundError) {
    return { error: "That payment no longer exists." };
  }

  if (error instanceof ExpenseNotFoundError) {
    return { error: "That expense no longer exists." };
  }

  return null;
}

/**
 * Reads a subset of fields, blanks included.
 *
 * Dropping blanks would make a *required* field arrive as absent, and Zod would
 * answer "expected string, received undefined" instead of the message the
 * schema actually wrote for it. The optional fields already turn "" into
 * undefined themselves.
 */
function read(formData: FormData, fields: readonly string[]) {
  const raw: Record<string, unknown> = {};

  for (const field of fields) {
    const value = formData.get(field);

    if (typeof value === "string") {
      raw[field] = value;
    }
  }

  return raw;
}

/**
 * Records a payment against an existing order.
 *
 * The counterpart to a counter sale: a deposit taken last week and the balance
 * settled on collection are two payments against one order.
 */
export async function recordPaymentAction(
  orderId: string,
  _previousState: FinanceFormState,
  formData: FormData,
): Promise<FinanceFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("payments.create")) {
    return { error: "You do not have permission to record payments." };
  }

  const parsed = paymentSchema.safeParse(
    read(formData, ["method", "amount", "referenceNumber", "notes"]),
  );

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  let result;

  try {
    result = await recordPayment(orderId, parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  revalidatePath("/finance/payments");

  return {
    success: result.balance.settled
      ? "Payment recorded. This order is now settled."
      : `Payment recorded. ${result.balance.outstanding.toFixed(2)} still outstanding.`,
  };
}

/**
 * Voids a payment.
 *
 * For money that never arrived. Money that *did* arrive and is going back is a
 * refund, which is a different record with a different meaning.
 */
export async function voidPaymentAction(
  paymentId: string,
  _previousState: FinanceFormState,
  formData: FormData,
): Promise<FinanceFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("payments.refund")) {
    return { error: "You do not have permission to void a payment." };
  }

  const parsed = voidPaymentSchema.safeParse({
    reason: formData.get("reason") ?? "",
  });

  if (!parsed.success) {
    return { error: "Say why this payment is being voided." };
  }

  try {
    await voidPayment(paymentId, parsed.data.reason, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/finance/payments");
  revalidatePath("/orders");

  return { success: "Payment voided." };
}

/** Gives money back, as its own record. */
export async function refundAction(
  orderId: string,
  _previousState: FinanceFormState,
  formData: FormData,
): Promise<FinanceFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("payments.refund")) {
    return { error: "You do not have permission to issue refunds." };
  }

  const parsed = refundSchema.safeParse(
    read(formData, ["method", "amount", "referenceNumber", "reason"]),
  );

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  let result;

  try {
    result = await processRefund(orderId, parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/finance/payments");
  revalidatePath("/pos/sales");

  return { success: `Refund ${result.refundNumber} recorded.` };
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

const EXPENSE_FIELDS = [
  "category",
  "expenseDate",
  "payee",
  "amount",
  "method",
  "referenceNumber",
  "description",
  "supplierId",
] as const;

export async function createExpenseAction(
  _previousState: FinanceFormState,
  formData: FormData,
): Promise<FinanceFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("expenses.create")) {
    return { error: "You do not have permission to record expenses." };
  }

  const parsed = expenseSchema.safeParse(read(formData, EXPENSE_FIELDS));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  let created;

  try {
    created = await createExpense(parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/finance/expenses");
  redirect(`/finance/expenses?q=${created.expenseNumber}`);
}

export async function updateExpenseAction(
  expenseId: string,
  _previousState: FinanceFormState,
  formData: FormData,
): Promise<FinanceFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("expenses.update")) {
    return { error: "You do not have permission to edit expenses." };
  }

  const parsed = expenseSchema.safeParse(read(formData, EXPENSE_FIELDS));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await updateExpense(expenseId, parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/finance/expenses");
  redirect("/finance/expenses");
}
