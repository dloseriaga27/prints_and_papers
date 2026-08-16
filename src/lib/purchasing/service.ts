import "server-only";

import type { PurchaseOrderStatus } from "@/generated/prisma/enums";
import { writeAuditLog } from "@/lib/audit/audit";
import type { Db } from "@/lib/db/client-type";
import { prisma } from "@/lib/db/prisma";
import { issueDocumentNumber } from "@/lib/documents/numbering";
import { recordMovement } from "@/lib/inventory/service";
import { parseTin } from "@/lib/tax/tin";
import type {
  PurchaseOrderInput,
  ReceiptInput,
} from "@/validations/purchase-order";
import type { SupplierInput } from "@/validations/supplier";

import {
  assertTransition,
  calculateOrderTotals,
  isEditable,
  isReceivable,
  planReceipt,
  PurchasingError,
  statusAfterReceipt,
} from "./orders";

/**
 * Purchasing writes.
 *
 * Every one is a transaction. The one that matters is `receivePurchaseOrder`:
 * booking a delivery in must update the order lines *and* write the stock
 * movements together, or the shop ends up with a purchase order that says the
 * goods arrived and a ledger that has never heard of them.
 */

export class SupplierNotFoundError extends Error {
  constructor(id: string) {
    super(`No supplier with id ${id}.`);
    this.name = "SupplierNotFoundError";
  }
}

export class PurchaseOrderNotFoundError extends Error {
  constructor(id: string) {
    super(`No purchase order with id ${id}.`);
    this.name = "PurchaseOrderNotFoundError";
  }
}

// ---------------------------------------------------------------------------
// Suppliers
// ---------------------------------------------------------------------------

function toSupplierColumns(input: SupplierInput) {
  const parsedTin = input.tin === undefined ? null : parseTin(input.tin);

  return {
    companyName: input.companyName,
    contactPerson: input.contactPerson ?? null,
    email: input.email ?? null,
    phone: input.phone ?? null,
    addressLine1: input.addressLine1 ?? null,
    addressLine2: input.addressLine2 ?? null,
    barangay: input.barangay ?? null,
    city: input.city ?? null,
    province: input.province ?? null,
    postalCode: input.postalCode ?? null,
    tin: parsedTin?.tin ?? null,
    branchCode: parsedTin?.branchCode ?? null,
    notes: input.notes ?? null,
    isActive: input.isActive,
  };
}

export async function createSupplier(
  input: SupplierInput,
  userId: string,
): Promise<{ id: string; supplierCode: string }> {
  return prisma.$transaction(async (tx) => {
    // Same concurrency-safe allocator as customer codes and invoice numbers.
    const code = await issueDocumentNumber(tx, "SUPPLIER");

    const created = await tx.supplier.create({
      data: {
        ...toSupplierColumns(input),
        supplierCode: code.formatted,
        createdById: userId,
      },
      select: {
        id: true,
        supplierCode: true,
        companyName: true,
        email: true,
        phone: true,
        isActive: true,
      },
    });

    await writeAuditLog(tx, {
      action: "SUPPLIER_CREATED",
      entityType: "Supplier",
      entityId: created.id,
      userId,
      newValues: created,
    });

    return { id: created.id, supplierCode: created.supplierCode };
  });
}

export async function updateSupplier(
  id: string,
  input: SupplierInput,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.supplier.findUnique({
      where: { id },
      select: {
        id: true,
        supplierCode: true,
        companyName: true,
        contactPerson: true,
        email: true,
        phone: true,
        tin: true,
        isActive: true,
      },
    });

    if (existing === null) {
      throw new SupplierNotFoundError(id);
    }

    const updated = await tx.supplier.update({
      where: { id },
      data: toSupplierColumns(input),
      select: {
        id: true,
        supplierCode: true,
        companyName: true,
        contactPerson: true,
        email: true,
        phone: true,
        tin: true,
        isActive: true,
      },
    });

    await writeAuditLog(tx, {
      action: "SUPPLIER_UPDATED",
      entityType: "Supplier",
      entityId: id,
      userId,
      oldValues: existing,
      newValues: updated,
    });
  });
}

// ---------------------------------------------------------------------------
// Purchase orders
// ---------------------------------------------------------------------------

/** `YYYY-MM-DD` to the UTC midnight a `@db.Date` column round-trips as. */
function toDateColumn(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/**
 * Loads an order for a status change or a receipt, locking its row first.
 *
 * The lock serialises concurrent receipts against the same order — without it
 * two deliveries booked at the same moment both read the same
 * `receivedQuantity` and the over-receipt check passes twice.
 */
async function lockOrder(
  tx: Db,
  id: string,
): Promise<{ id: string; status: PurchaseOrderStatus; poNumber: string }> {
  const locked = await tx.$queryRaw<
    { id: string; status: PurchaseOrderStatus; po_number: string }[]
  >`SELECT id, status, po_number FROM purchase_orders WHERE id = ${id} FOR UPDATE`;

  const row = locked[0];

  if (row === undefined) {
    throw new PurchaseOrderNotFoundError(id);
  }

  return { id: row.id, status: row.status, poNumber: row.po_number };
}

export async function createPurchaseOrder(
  input: PurchaseOrderInput,
  userId: string,
): Promise<{ id: string; poNumber: string }> {
  const totals = calculateOrderTotals(input.items);

  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.findUnique({
      where: { id: input.supplierId },
      select: { id: true, isActive: true },
    });

    if (supplier === null) {
      throw new SupplierNotFoundError(input.supplierId);
    }

    if (!supplier.isActive) {
      throw new PurchasingError(
        "NOT_EDITABLE",
        "That supplier is inactive. Reactivate it before ordering from it.",
        "supplierId",
      );
    }

    const number = await issueDocumentNumber(tx, "PURCHASE_ORDER");

    const created = await tx.purchaseOrder.create({
      data: {
        poNumber: number.formatted,
        supplierId: input.supplierId,
        orderDate: toDateColumn(input.orderDate),
        expectedDate:
          input.expectedDate === undefined
            ? null
            : toDateColumn(input.expectedDate),
        notes: input.notes ?? null,
        subtotal: totals.subtotal,
        taxTotal: totals.taxTotal,
        total: totals.total,
        createdById: userId,
        items: {
          create: totals.lines.map((line) => ({
            materialId: line.materialId,
            quantity: line.quantity,
            unitCost: line.unitCost,
            lineTotal: line.lineTotal,
          })),
        },
      },
      select: { id: true, poNumber: true, status: true, total: true },
    });

    await writeAuditLog(tx, {
      action: "PURCHASE_ORDER_CREATED",
      entityType: "PurchaseOrder",
      entityId: created.id,
      userId,
      newValues: { ...created, total: created.total.toFixed(2) },
    });

    return { id: created.id, poNumber: created.poNumber };
  });
}

/**
 * Replaces the lines and details of a **draft** order.
 *
 * Lines are deleted and re-created rather than diffed: a draft has no receipts
 * against it, so nothing references them, and a diff would be more code with
 * more ways to leave a stale line behind.
 */
export async function updatePurchaseOrder(
  id: string,
  input: PurchaseOrderInput,
  userId: string,
): Promise<void> {
  const totals = calculateOrderTotals(input.items);

  await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);

    if (!isEditable(order.status)) {
      throw new PurchasingError(
        "NOT_EDITABLE",
        `${order.poNumber} has already been sent to the supplier, so what was ordered can no longer be changed.`,
      );
    }

    await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });

    const updated = await tx.purchaseOrder.update({
      where: { id },
      data: {
        supplierId: input.supplierId,
        orderDate: toDateColumn(input.orderDate),
        expectedDate:
          input.expectedDate === undefined
            ? null
            : toDateColumn(input.expectedDate),
        notes: input.notes ?? null,
        subtotal: totals.subtotal,
        taxTotal: totals.taxTotal,
        total: totals.total,
        items: {
          create: totals.lines.map((line) => ({
            materialId: line.materialId,
            quantity: line.quantity,
            unitCost: line.unitCost,
            lineTotal: line.lineTotal,
          })),
        },
      },
      select: { id: true, poNumber: true, total: true },
    });

    await writeAuditLog(tx, {
      action: "PURCHASE_ORDER_UPDATED",
      entityType: "PurchaseOrder",
      entityId: id,
      userId,
      newValues: { ...updated, total: updated.total.toFixed(2) },
    });
  });
}

/** Marks a draft as sent to the supplier. Nothing about it may change after. */
export async function markOrdered(id: string, userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);

    assertTransition(order.status, "ORDERED");

    const items = await tx.purchaseOrderItem.count({
      where: { purchaseOrderId: id },
    });

    if (items === 0) {
      throw new PurchasingError(
        "NO_ITEMS",
        "Add at least one material before sending this to the supplier.",
      );
    }

    await tx.purchaseOrder.update({
      where: { id },
      data: { status: "ORDERED", orderedAt: new Date() },
    });

    await writeAuditLog(tx, {
      action: "PURCHASE_ORDER_STATUS_CHANGED",
      entityType: "PurchaseOrder",
      entityId: id,
      userId,
      oldValues: { status: order.status },
      newValues: { status: "ORDERED" },
    });
  });
}

/**
 * Cancels an order.
 *
 * Stock already received stays received: those movements record goods that
 * physically arrived, and deleting them to tidy up a cancellation would make
 * the ledger a work of fiction. A cancelled order simply stops expecting the
 * rest.
 */
export async function cancelPurchaseOrder(
  id: string,
  reason: string,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);

    assertTransition(order.status, "CANCELLED");

    await tx.purchaseOrder.update({
      where: { id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledReason: reason,
      },
    });

    await writeAuditLog(tx, {
      action: "PURCHASE_ORDER_CANCELLED",
      entityType: "PurchaseOrder",
      entityId: id,
      userId,
      oldValues: { status: order.status },
      newValues: { status: "CANCELLED", reason },
    });
  });
}

export type ReceiptResult = {
  status: PurchaseOrderStatus;
  /** How many lines had stock booked in. */
  lines: number;
};

/**
 * Books a delivery in.
 *
 * One transaction does all of it: update each line's received quantity, write a
 * `PURCHASE` movement per line through the Phase 6 ledger, refresh the
 * material's latest known cost, and move the order to PARTIALLY_RECEIVED or
 * RECEIVED. If any part fails — an over-receipt, a missing material — nothing
 * is written, so stock never reflects a delivery the paperwork does not.
 *
 * The movements carry `referenceType`/`referenceId` pointing back here, so any
 * quantity on the ledger can be traced to the order that brought it in.
 */
export async function receivePurchaseOrder(
  id: string,
  input: ReceiptInput,
  userId: string,
): Promise<ReceiptResult> {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);

    if (!isReceivable(order.status)) {
      throw new PurchasingError(
        "NOT_RECEIVABLE",
        order.status === "DRAFT"
          ? `${order.poNumber} is still a draft. Mark it as ordered before receiving stock against it.`
          : `${order.poNumber} is ${order.status.toLowerCase().replace("_", " ")}; no more stock can be received against it.`,
      );
    }

    const items = await tx.purchaseOrderItem.findMany({
      where: { purchaseOrderId: id },
      select: {
        id: true,
        materialId: true,
        quantity: true,
        unitCost: true,
        receivedQuantity: true,
      },
    });

    // Throws before anything is written if the receipt is not allowed.
    const planned = planReceipt(items, input.lines);
    const byId = new Map(items.map((item) => [item.id, item]));

    for (const receipt of planned) {
      const item = byId.get(receipt.itemId);

      if (item === undefined) {
        throw new PurchaseOrderNotFoundError(id);
      }

      await tx.purchaseOrderItem.update({
        where: { id: item.id },
        data: { receivedQuantity: receipt.receivedTotal },
      });

      // The ledger is the only way stock moves. `recordMovement` takes the
      // transaction handle, so a failure here rolls the receipt back with it.
      await recordMovement(
        tx,
        {
          materialId: item.materialId,
          type: "PURCHASE",
          amount: receipt.quantity.toFixed(4),
          unitCost: item.unitCost.toFixed(4),
          referenceType: "PurchaseOrder",
          referenceId: id,
          reason: `Received on ${order.poNumber}`,
        },
        userId,
      );

      // "Latest known purchase cost", per the Material model. Past movements
      // keep the cost they were recorded at, so this never rewrites history.
      await tx.material.update({
        where: { id: item.materialId },
        data: { costPerUnit: item.unitCost },
      });
    }

    const after = items.map((item) => {
      const receipt = planned.find((line) => line.itemId === item.id);

      return {
        id: item.id,
        quantity: item.quantity,
        receivedQuantity: receipt?.receivedTotal ?? item.receivedQuantity,
      };
    });

    const status = statusAfterReceipt(after);

    await tx.purchaseOrder.update({
      where: { id },
      data: {
        status,
        ...(status === "RECEIVED" ? { receivedAt: new Date() } : {}),
      },
    });

    await writeAuditLog(tx, {
      action: "PURCHASE_ORDER_RECEIVED",
      entityType: "PurchaseOrder",
      entityId: id,
      userId,
      oldValues: { status: order.status },
      newValues: {
        status,
        received: planned.map((line) => ({
          itemId: line.itemId,
          quantity: line.quantity.toFixed(4),
        })),
      },
    });

    return { status, lines: planned.length };
  });
}

/** Re-export so callers can narrow on the domain error without a deep import. */
export { PurchasingError } from "./orders";
export type { PurchasingErrorCode } from "./orders";
