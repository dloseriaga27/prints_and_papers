import { z } from "zod";

import { parseDecimal } from "@/lib/money";

/**
 * Boundary validation for purchase orders.
 *
 * Note what these schemas do **not** accept: a subtotal, a tax amount or a
 * total. Money on a purchase order is derived from its lines by
 * `calculateOrderTotals` on the server, and `strictObject` means sending one of
 * those keys is an error rather than something quietly ignored.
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

const nonNegativeAmount = z
  .union([z.string().trim().min(1), z.number()])
  .refine((value) => {
    const parsed = parseDecimal(value);

    return parsed !== null && !parsed.isNegative();
  }, "Enter a number that is not negative");

export const purchaseOrderItemSchema = z.strictObject({
  materialId: z.uuid("Pick a material"),
  quantity: positiveAmount,
  unitCost: nonNegativeAmount,
});

export const purchaseOrderSchema = z
  .strictObject({
    supplierId: z.uuid("Pick a supplier"),
    orderDate: calendarDate,
    expectedDate: z
      .union([z.literal(""), calendarDate])
      .optional()
      .transform((value) => (value === "" ? undefined : value)),
    notes: optionalText(2000),
    items: z
      .array(purchaseOrderItemSchema)
      .min(1, "Add at least one material")
      .max(200),
  })
  .superRefine((order, ctx) => {
    if (
      order.expectedDate !== undefined &&
      order.expectedDate < order.orderDate
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["expectedDate"],
        message: "Delivery cannot be expected before the order was placed.",
      });
    }

    const seen = new Set<string>();

    for (const item of order.items) {
      if (seen.has(item.materialId)) {
        ctx.addIssue({
          code: "custom",
          path: ["items"],
          message:
            "Each material can appear only once. Combine the quantities instead.",
        });

        return;
      }

      seen.add(item.materialId);
    }
  });

export type PurchaseOrderInput = z.infer<typeof purchaseOrderSchema>;

/**
 * A goods receipt.
 *
 * Quantities are what arrived *now*, not a running total, and blank lines are
 * allowed: the form lists every outstanding line and most deliveries only fill
 * some of them. `planReceipt` skips the blanks and refuses an empty receipt.
 */
export const receiptSchema = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        itemId: z.uuid("Not a purchase order line"),
        quantity: z
          .union([z.literal(""), nonNegativeAmount])
          .transform((value) => (value === "" ? "0" : value)),
      }),
    )
    .min(1)
    .max(200),
});

export type ReceiptInput = z.infer<typeof receiptSchema>;

export const cancelOrderSchema = z.strictObject({
  reason: z.string().trim().min(1, "Say why this is being cancelled").max(300),
});
