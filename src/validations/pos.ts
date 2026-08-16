import { z } from "zod";

import { parseDecimal } from "@/lib/money";
import { orderItemSchema } from "@/validations/order";

/**
 * Boundary validation for the point of sale.
 *
 * As with orders, nothing that costs money crosses this boundary: the cart is
 * products and measurements, and the payments say how much was applied and how.
 * There is no total, no unit price and no line subtotal — the server prices the
 * cart from the catalogue and then checks the payments against *its* figure,
 * not against one the browser sent (CLAUDE.md — "POS totals must be
 * recalculated on the server").
 */

export const PAYMENT_METHODS = [
  "CASH",
  "GCASH",
  "MAYA",
  "BANK_TRANSFER",
  "CARD",
  "SHOPEE",
  "TIKTOK_SHOP",
  "OTHER",
] as const;

const positiveAmount = z
  .union([z.string().trim().min(1), z.number()])
  .refine((value) => {
    const parsed = parseDecimal(value);

    return parsed !== null && parsed.greaterThan(0);
  }, "Enter an amount greater than zero");

export const tenderSchema = z.strictObject({
  method: z.enum(PAYMENT_METHODS),
  amount: positiveAmount,
  referenceNumber: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
});

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

/**
 * Who the document is made out to, when that is not the customer record.
 *
 * Every field is optional: a walk-in who gives nothing still gets a document,
 * and a walk-in who gives a name gets one that identifies them. This never
 * creates a customer — see the note on `SalesDocument.buyerName`.
 */
export const buyerSchema = z.strictObject({
  name: optionalText(200),
  phone: optionalText(40),
  address: optionalText(300),
});

export const checkoutSchema = z.strictObject({
  customerId: z.uuid("Pick a customer"),
  buyer: buyerSchema.optional(),
  /** The cart. Same shape as an order line — a sale is an order. */
  items: z.array(orderItemSchema).min(1, "The cart is empty").max(200),
  /**
   * No minimum here on purpose. Whether a payment is required depends on the
   * total, which only the server knows — `settle` refuses an unpaid sale that
   * costs something and allows a zero-value one. Splitting that rule across
   * both layers would let them drift.
   */
  payments: z.array(tenderSchema).max(10),
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;
