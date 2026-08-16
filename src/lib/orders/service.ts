import "server-only";

import type { OrderStatus } from "@/generated/prisma/enums";
import { writeAuditLog } from "@/lib/audit/audit";
import { quoteProductLine, type QuotedLine } from "@/lib/catalog/quote";
import type { Db } from "@/lib/db/client-type";
import { prisma } from "@/lib/db/prisma";
import { issueDocumentNumber } from "@/lib/documents/numbering";
import { calculatePriceTotals } from "@/lib/pricing";
import type { OrderInput, OrderScheduleInput } from "@/validations/order";

import {
  assertTransition,
  isEditable,
  OrderError,
  resumeTarget,
} from "./status";

/**
 * Order writes.
 *
 * The rule this module exists to enforce: **the money is computed here, from
 * the catalogue and the tax configuration, and never taken from the caller.**
 * `quoteProductLine` loads the price in force on the order date and the tax
 * treatment that applied then; `calculatePriceTotals` aggregates. The request
 * supplies a product and measurements, nothing else that costs money.
 *
 * Every write is a transaction carrying its own audit record, and every status
 * change also writes a history row — a status with no record of who moved it
 * and when is not much of a status.
 */

export class OrderNotFoundError extends Error {
  constructor(id: string) {
    super(`No order with id ${id}.`);
    this.name = "OrderNotFoundError";
  }
}

export class CustomerNotFoundError extends Error {
  constructor(id: string) {
    super(`No customer with id ${id}.`);
    this.name = "CustomerNotFoundError";
  }
}

/** `YYYY-MM-DD` to the UTC midnight a `@db.Date` column round-trips as. */
function toDateColumn(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/**
 * Prices every requested line against the catalogue.
 *
 * `at` fixes which catalogue price and which tax configuration apply, so an
 * order placed today is priced by today's catalogue and stays explicable after
 * the price moves on.
 */
async function priceLines(
  input: OrderInput,
  at: Date,
): Promise<{ quoted: QuotedLine[]; requested: OrderInput["items"] }> {
  const quoted: QuotedLine[] = [];

  for (const item of input.items) {
    quoted.push(
      await quoteProductLine(
        item.productId,
        {
          quantity: item.quantity,
          ...(item.width === undefined ? {} : { width: item.width }),
          ...(item.height === undefined ? {} : { height: item.height }),
          ...(item.length === undefined ? {} : { length: item.length }),
          ...(item.pages === undefined ? {} : { pages: item.pages }),
          ...(item.hours === undefined ? {} : { hours: item.hours }),
          ...(item.customUnits === undefined
            ? {}
            : { customUnits: item.customUnits }),
          ...(item.discountType === undefined || item.discountValue === undefined
            ? {}
            : {
                discount: {
                  type: item.discountType,
                  value: item.discountValue,
                },
              }),
        },
        at,
      ),
    );
  }

  return { quoted, requested: input.items };
}

/** Maps a priced line plus what was asked for onto the item columns. */
function toItemRows(
  quoted: readonly QuotedLine[],
  requested: OrderInput["items"],
) {
  return quoted.map((line, index) => {
    const item = requested[index];

    return {
      productId: line.productId,
      sku: line.sku,
      productName: line.productName,
      description: null,
      pricingType: line.pricingType,
      dimensionUnit: null,
      priceUnit: null,
      width: item?.width === undefined ? null : String(item.width),
      height: item?.height === undefined ? null : String(item.height),
      length: item?.length === undefined ? null : String(item.length),
      pages: item?.pages === undefined ? null : String(item.pages),
      hours: item?.hours === undefined ? null : String(item.hours),
      customUnits:
        item?.customUnits === undefined ? null : String(item.customUnits),
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      billableUnits: line.billableUnits,
      billableUnitLabel: line.billableUnitLabel,
      unitSubtotal: line.unitSubtotal,
      subtotal: line.subtotal,
      discountType: item?.discountType ?? null,
      discountValue:
        item?.discountValue === undefined ? null : String(item.discountValue),
      discountAmount: line.discountAmount,
      netAmount: line.netAmount,
      taxCategory: line.taxCategory,
      taxRate: line.taxRate,
      taxInclusive: line.taxInclusive,
      taxAmount: line.taxAmount,
      taxableBase: line.taxableBase,
      total: line.total,
      // Kept verbatim so a line can be explained months later without
      // re-deriving it against a configuration that has since changed.
      derivation: line.steps,
      notes: item?.notes ?? null,
      sortOrder: index,
    };
  });
}

/** Order-level money, aggregated from the priced lines. */
function toOrderTotals(quoted: readonly QuotedLine[]) {
  const totals = calculatePriceTotals(quoted);

  return {
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    taxTotal: totals.taxTotal,
    // Matches the CHECK on `orders`: total = subtotal - discount + tax.
    total: totals.subtotal.minus(totals.discountTotal).plus(totals.taxTotal),
  };
}

export async function createOrder(
  input: OrderInput,
  userId: string,
  at: Date = new Date(),
): Promise<{ id: string; orderNumber: string }> {
  // Priced before the transaction opens: quoting reads the catalogue and the
  // tax configuration, and a failure there should not hold a document number.
  const { quoted, requested } = await priceLines(input, at);
  const totals = toOrderTotals(quoted);

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({
      where: { id: input.customerId },
      select: { id: true, status: true },
    });

    if (customer === null) {
      throw new CustomerNotFoundError(input.customerId);
    }

    if (customer.status === "ARCHIVED") {
      throw new OrderError(
        "NOT_EDITABLE",
        "That customer is archived. Restore them before raising an order.",
        "customerId",
      );
    }

    const number = await issueDocumentNumber(tx, "ORDER");

    const created = await tx.order.create({
      data: {
        orderNumber: number.formatted,
        customerId: input.customerId,
        source: input.source,
        status: "QUOTE",
        priority: input.priority,
        dueDate:
          input.dueDate === undefined ? null : toDateColumn(input.dueDate),
        assignedToId: input.assignedToId ?? null,
        notes: input.notes ?? null,
        ...totals,
        createdById: userId,
        items: { create: toItemRows(quoted, requested) },
        // The order's own creation is the first row of its history, so the
        // trail starts where the order does rather than at the first change.
        history: {
          create: {
            fromStatus: null,
            toStatus: "QUOTE",
            reason: "Order created",
            changedById: userId,
          },
        },
      },
      select: { id: true, orderNumber: true, total: true, status: true },
    });

    await writeAuditLog(tx, {
      action: "ORDER_CREATED",
      entityType: "Order",
      entityId: created.id,
      userId,
      newValues: { ...created, total: created.total.toFixed(2) },
    });

    return { id: created.id, orderNumber: created.orderNumber };
  });
}

/**
 * Replaces the lines of an order that has not been paid for or started.
 *
 * Re-prices from the catalogue rather than trusting what is already stored: an
 * edit is a fresh statement of what is being bought, and it must be costed the
 * same way a new order is.
 */
export async function updateOrder(
  id: string,
  input: OrderInput,
  userId: string,
  at: Date = new Date(),
): Promise<void> {
  const { quoted, requested } = await priceLines(input, at);
  const totals = toOrderTotals(quoted);

  await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);

    if (!isEditable(order.status)) {
      throw new OrderError(
        "NOT_EDITABLE",
        `${order.orderNumber} has moved past quoting, so what was ordered can no longer be changed. Cancel it and raise a new one if the work has changed.`,
      );
    }

    await tx.orderItem.deleteMany({ where: { orderId: id } });

    const updated = await tx.order.update({
      where: { id },
      data: {
        customerId: input.customerId,
        source: input.source,
        priority: input.priority,
        dueDate:
          input.dueDate === undefined ? null : toDateColumn(input.dueDate),
        assignedToId: input.assignedToId ?? null,
        notes: input.notes ?? null,
        ...totals,
        items: { create: toItemRows(quoted, requested) },
      },
      select: { id: true, orderNumber: true, total: true },
    });

    await writeAuditLog(tx, {
      action: "ORDER_UPDATED",
      entityType: "Order",
      entityId: id,
      userId,
      newValues: { ...updated, total: updated.total.toFixed(2) },
    });
  });
}

/**
 * Loads an order for a status change, locking its row first.
 *
 * The lock serialises concurrent status changes: without it two people moving
 * the same job at once both read the old status and both pass the transition
 * check, and the history ends up claiming two different things happened next.
 */
async function lockOrder(
  tx: Db,
  id: string,
): Promise<{ id: string; status: OrderStatus; orderNumber: string }> {
  const locked = await tx.$queryRaw<
    { id: string; status: OrderStatus; order_number: string }[]
  >`SELECT id, status, order_number FROM orders WHERE id = ${id} FOR UPDATE`;

  const row = locked[0];

  if (row === undefined) {
    throw new OrderNotFoundError(id);
  }

  return { id: row.id, status: row.status, orderNumber: row.order_number };
}

export type StatusChange = {
  status: OrderStatus;
  reason?: string | undefined;
};

/**
 * Moves an order to a new status.
 *
 * The transition is validated by the pure status machine, so what is legal is
 * decided in one tested place rather than by whatever the UI happened to offer.
 */
export async function changeOrderStatus(
  id: string,
  change: StatusChange,
  userId: string,
): Promise<{ status: OrderStatus }> {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);

    assertTransition(order.status, change.status, change.reason);

    const now = new Date();

    await tx.order.update({
      where: { id },
      data: {
        status: change.status,
        ...(change.status === "COMPLETED" ? { completedAt: now } : {}),
        ...(change.status === "CANCELLED"
          ? { cancelledAt: now, cancelledReason: change.reason ?? null }
          : {}),
        // "Placed" is the first moment the order stopped being a quote.
        ...(order.status === "QUOTE" && change.status !== "CANCELLED"
          ? { placedAt: now }
          : {}),
      },
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId: id,
        fromStatus: order.status,
        toStatus: change.status,
        reason: change.reason ?? null,
        changedById: userId,
      },
    });

    await writeAuditLog(tx, {
      action:
        change.status === "CANCELLED"
          ? "ORDER_CANCELLED"
          : "ORDER_STATUS_CHANGED",
      entityType: "Order",
      entityId: id,
      userId,
      oldValues: { status: order.status },
      newValues: { status: change.status, reason: change.reason ?? null },
    });

    return { status: change.status };
  });
}

/**
 * Lifts a hold, returning the order to the status it was held from.
 *
 * Reading the origin out of the history is the whole reason `fromStatus` is
 * stored: a job put on hold during quality check goes back to quality check,
 * not to some default the UI picked.
 */
export async function resumeOrder(
  id: string,
  userId: string,
): Promise<{ status: OrderStatus }> {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);

    const history = await tx.orderStatusHistory.findMany({
      where: { orderId: id },
      orderBy: { changedAt: "asc" },
      select: { fromStatus: true, toStatus: true },
    });

    const target = resumeTarget(order.status, history);

    await tx.order.update({ where: { id }, data: { status: target } });

    await tx.orderStatusHistory.create({
      data: {
        orderId: id,
        fromStatus: order.status,
        toStatus: target,
        reason: "Hold lifted",
        changedById: userId,
      },
    });

    await writeAuditLog(tx, {
      action: "ORDER_STATUS_CHANGED",
      entityType: "Order",
      entityId: id,
      userId,
      oldValues: { status: order.status },
      newValues: { status: target, reason: "Hold lifted" },
    });

    return { status: target };
  });
}

/** Due date, priority and who is doing the work. Never touches money. */
export async function updateSchedule(
  id: string,
  input: OrderScheduleInput,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUnique({
      where: { id },
      select: { id: true, priority: true, dueDate: true, assignedToId: true },
    });

    if (existing === null) {
      throw new OrderNotFoundError(id);
    }

    const updated = await tx.order.update({
      where: { id },
      data: {
        priority: input.priority,
        dueDate:
          input.dueDate === undefined ? null : toDateColumn(input.dueDate),
        assignedToId: input.assignedToId ?? null,
      },
      select: { id: true, priority: true, dueDate: true, assignedToId: true },
    });

    await writeAuditLog(tx, {
      action: "ORDER_UPDATED",
      entityType: "Order",
      entityId: id,
      userId,
      oldValues: existing,
      newValues: updated,
    });
  });
}

/** Re-export so callers can narrow without a deep import. */
export { OrderError } from "./status";
export type { OrderErrorCode } from "./status";
