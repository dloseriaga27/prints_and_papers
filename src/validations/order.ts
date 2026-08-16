import { z } from "zod";

import { parseDecimal } from "@/lib/money";

/**
 * Boundary validation for orders.
 *
 * Note what these schemas do **not** accept: a unit price, a line subtotal, a
 * discount amount in pesos on the order, or any total. The browser supplies the
 * product and the measurements; the server loads the price from the catalogue
 * and the tax treatment from the configuration, then computes every figure
 * (CLAUDE.md — "Never trust the browser for totals, discounts, tax ... or
 * product prices"). `strictObject` means sending one of those keys is an error
 * rather than something quietly ignored.
 */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

/** `YYYY-MM-DD`, the format a native date input posts. */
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
  }, "Enter a number greater than zero");

const optionalPositiveAmount = z
  .union([z.literal(""), positiveAmount])
  .optional()
  .transform((value) => (value === "" ? undefined : value));

export const ORDER_SOURCES = [
  "POS",
  "WALK_IN",
  "WEBSITE",
  "SHOPEE",
  "TIKTOK_SHOP",
  "MANUAL",
] as const;

export const ORDER_PRIORITIES = ["NORMAL", "RUSH"] as const;

export const DISCOUNT_TYPES = ["PERCENTAGE", "AMOUNT"] as const;

/**
 * One requested line.
 *
 * Measurements are all optional here because which ones are required depends on
 * the product's pricing type, and only the server knows that. The pricing engine
 * rejects a missing measurement with a message naming the one it needed.
 */
export const orderItemSchema = z.strictObject({
  productId: z.uuid("Pick a product"),
  quantity: positiveAmount,
  width: optionalPositiveAmount,
  height: optionalPositiveAmount,
  length: optionalPositiveAmount,
  pages: optionalPositiveAmount,
  hours: optionalPositiveAmount,
  customUnits: optionalPositiveAmount,
  discountType: z.enum(DISCOUNT_TYPES).optional(),
  discountValue: optionalPositiveAmount,
  notes: optionalText(500),
});

export const orderSchema = z
  .strictObject({
    customerId: z.uuid("Pick a customer"),
    source: z.enum(ORDER_SOURCES).default("MANUAL"),
    priority: z.enum(ORDER_PRIORITIES).default("NORMAL"),
    dueDate: z
      .union([z.literal(""), calendarDate])
      .optional()
      .transform((value) => (value === "" ? undefined : value)),
    assignedToId: z
      .union([z.literal(""), z.uuid("Pick a member of staff")])
      .optional()
      .transform((value) => (value === "" ? undefined : value)),
    notes: optionalText(2000),
    items: z.array(orderItemSchema).min(1, "Add at least one line").max(200),
  })
  .superRefine((order, ctx) => {
    for (const [index, item] of order.items.entries()) {
      // A discount type without a value (or the reverse) is half a discount,
      // and guessing which half was meant is how a line gets mispriced.
      const hasType = item.discountType !== undefined;
      const hasValue = item.discountValue !== undefined;

      if (hasType !== hasValue) {
        ctx.addIssue({
          code: "custom",
          path: ["items", index, "discountValue"],
          message: "A discount needs both a type and a value.",
        });
      }

      if (item.discountType === "PERCENTAGE" && hasValue) {
        const parsed = parseDecimal(item.discountValue as string | number);

        if (parsed !== null && parsed.greaterThan(100)) {
          ctx.addIssue({
            code: "custom",
            path: ["items", index, "discountValue"],
            message: "A percentage discount cannot exceed 100.",
          });
        }
      }
    }
  });

export type OrderInput = z.infer<typeof orderSchema>;

export const ORDER_STATUSES = [
  "QUOTE",
  "PENDING_PAYMENT",
  "DEPOSIT_PAID",
  "PAID",
  "FOR_DESIGN",
  "DESIGN_APPROVED",
  "FOR_PRINTING",
  "PRINTING",
  "QUALITY_CHECK",
  "READY_FOR_PICKUP",
  "COMPLETED",
  "ON_HOLD",
  "CANCELLED",
  "REFUNDED",
] as const;

/**
 * A status change.
 *
 * The reason is optional here and required by `assertTransition` for the
 * statuses that need one — the rule belongs with the status machine, which is
 * pure and tested, not duplicated in a schema that would drift from it.
 */
export const orderStatusChangeSchema = z.strictObject({
  status: z.enum(ORDER_STATUSES),
  reason: optionalText(300),
});

export type OrderStatusChangeInput = z.infer<typeof orderStatusChangeSchema>;

/** Scheduling fields, editable at any point while the order is live. */
export const orderScheduleSchema = z.strictObject({
  priority: z.enum(ORDER_PRIORITIES),
  dueDate: z
    .union([z.literal(""), calendarDate])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  assignedToId: z
    .union([z.literal(""), z.uuid("Pick a member of staff")])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
});

export type OrderScheduleInput = z.infer<typeof orderScheduleSchema>;
