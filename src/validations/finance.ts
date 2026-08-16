import { z } from "zod";

import { parseDecimal } from "@/lib/money";
import { PAYMENT_METHODS } from "@/validations/pos";

/**
 * Boundary validation for finance.
 *
 * Amounts are checked for shape here and for *meaning* in `settlement.ts` —
 * whether a payment exceeds what is owed, or a refund exceeds what was
 * received, depends on the order, which only the server can see.
 */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

const calendarDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date")
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)), {
    message: "Enter a real date",
  });

const positiveAmount = z
  .union([z.string().trim().min(1), z.number()])
  .refine((value) => {
    const parsed = parseDecimal(value);

    return parsed !== null && parsed.greaterThan(0);
  }, "Enter an amount greater than zero");

export const paymentSchema = z.strictObject({
  method: z.enum(PAYMENT_METHODS),
  amount: positiveAmount,
  referenceNumber: optionalText(80),
  notes: optionalText(500),
});

export type PaymentInput = z.infer<typeof paymentSchema>;

export const refundSchema = z.strictObject({
  method: z.enum(PAYMENT_METHODS),
  amount: positiveAmount,
  referenceNumber: optionalText(80),
  /** Required, unlike a payment's notes — see `checkRefund`. */
  reason: z.string().trim().min(1, "Say why this money is being given back").max(300),
});

export type RefundInput = z.infer<typeof refundSchema>;

export const voidPaymentSchema = z.strictObject({
  reason: z.string().trim().min(1, "Say why this payment is being voided").max(300),
});

export const EXPENSE_CATEGORIES = [
  "RENT",
  "ELECTRICITY",
  "INTERNET",
  "SALARIES",
  "MATERIALS",
  "INK",
  "EQUIPMENT",
  "MAINTENANCE",
  "TRANSPORTATION",
  "DELIVERY",
  "ADVERTISING",
  "SOFTWARE",
  "BANK_FEES",
  "MARKETPLACE_FEES",
  "OTHER",
] as const;

export const expenseSchema = z.strictObject({
  category: z.enum(EXPENSE_CATEGORIES),
  expenseDate: calendarDate,
  payee: z.string().trim().min(1, "Who was paid?").max(200),
  amount: positiveAmount,
  method: z.enum(PAYMENT_METHODS),
  referenceNumber: optionalText(80),
  description: optionalText(1000),
  supplierId: z
    .union([z.literal(""), z.uuid("Pick a supplier")])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
});

export type ExpenseInput = z.infer<typeof expenseSchema>;
