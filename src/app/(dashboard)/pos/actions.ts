"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import { PricingError, QuoteError } from "@/lib/catalog/quote";
import { DocumentNumberError } from "@/lib/documents/numbering";
import {
  checkout,
  PosCustomerNotFoundError,
  voidSalesDocument,
} from "@/lib/pos/checkout";
import { PosError } from "@/lib/pos/checkout-rules";
import { checkoutSchema } from "@/validations/pos";

export type PosFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: string;
  /** Set on a completed sale, so the terminal can show the receipt. */
  sale?: {
    orderId: string;
    orderNumber: string;
    documentId: string;
    documentNumber: string;
    paid: string;
    balance: string;
  };
};

/** Turns a domain error into something the terminal can show. */
function toFormState(error: unknown): PosFormState | null {
  if (error instanceof PosError) {
    return {
      error: error.message,
      ...(error.field === undefined
        ? {}
        : { fieldErrors: { [error.field]: [error.message] } }),
    };
  }

  // The honest answer to "why could this sale not be priced".
  if (error instanceof QuoteError || error instanceof PricingError) {
    return { error: error.message, fieldErrors: { items: [error.message] } };
  }

  // The one that stops a sale dead under a BIR-authorised range: no serials
  // recorded, or the booklet is used up.
  if (error instanceof DocumentNumberError) {
    return { error: error.message };
  }

  if (error instanceof PosCustomerNotFoundError) {
    return { error: "That customer no longer exists." };
  }

  return null;
}

/**
 * Completes a sale.
 *
 * The whole payload is JSON in one field rather than a flat form: the cart is a
 * nested structure the terminal builds up client-side, and flattening it into
 * `items[0].width` keys only to reassemble them here would be work with no
 * benefit. It is validated by the same strict schema either way — and it still
 * carries no prices.
 */
export async function checkoutAction(
  _previousState: PosFormState,
  formData: FormData,
): Promise<PosFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("pos.create")) {
    return { error: "You do not have permission to complete a sale." };
  }

  const raw = formData.get("cart");

  if (typeof raw !== "string") {
    return { error: "The cart did not reach the server. Try again." };
  }

  let parsedJson: unknown;

  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return { error: "The cart could not be read. Try again." };
  }

  const parsed = checkoutSchema.safeParse(parsedJson);

  if (!parsed.success) {
    return {
      error: "Check the cart and the payment.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  let result;

  try {
    result = await checkout(parsed.data, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/pos");
  revalidatePath("/orders");
  revalidatePath("/dashboard");

  return {
    success: result.settlement.settled
      ? `Paid in full. ${result.documentNumber} issued.`
      : `Deposit taken. ${result.documentNumber} issued, ${result.settlement.balance.toFixed(2)} outstanding.`,
    sale: {
      orderId: result.orderId,
      orderNumber: result.orderNumber,
      documentId: result.documentId,
      documentNumber: result.documentNumber,
      paid: result.settlement.paid.toFixed(2),
      balance: result.settlement.balance.toFixed(2),
    },
  };
}

/**
 * Voids a sales document.
 *
 * Never a delete: the number was issued, and a gap in the series is worse than
 * a void in it. The payments against it are voided in the same transaction.
 */
export async function voidDocumentAction(
  documentId: string,
  _previousState: PosFormState,
  formData: FormData,
): Promise<PosFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("invoices.void")) {
    return { error: "You do not have permission to void a document." };
  }

  const reason = formData.get("reason");

  if (typeof reason !== "string" || reason.trim() === "") {
    return { error: "Say why this document is being voided." };
  }

  try {
    await voidSalesDocument(documentId, reason.trim(), user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/pos");
  revalidatePath(`/pos/receipt/${documentId}`);

  return { success: "Document voided." };
}
