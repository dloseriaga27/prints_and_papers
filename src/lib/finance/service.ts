import "server-only";

import type { OrderStatus } from "@/generated/prisma/enums";
import { writeAuditLog } from "@/lib/audit/audit";
import type { Db } from "@/lib/db/client-type";
import { prisma } from "@/lib/db/prisma";
import { issueDocumentNumber } from "@/lib/documents/numbering";
import type { ExpenseInput, PaymentInput, RefundInput } from "@/validations/finance";

import {
  balanceOf,
  checkPayment,
  checkRefund,
  FinanceError,
  statusAfterPayment,
  statusAfterRefund,
  type Balance,
} from "./settlement";

/**
 * Finance writes.
 *
 * Every one is a transaction, and none of them edits money that has already
 * moved. A payment taken in error is *voided*; money given back is a *refund*
 * with its own number and reason. Both stay on the record, because a ledger
 * that only shows the net is a ledger that cannot be audited.
 */

export class OrderNotFoundError extends Error {
  constructor(id: string) {
    super(`No order with id ${id}.`);
    this.name = "OrderNotFoundError";
  }
}

export class PaymentNotFoundError extends Error {
  constructor(id: string) {
    super(`No payment with id ${id}.`);
    this.name = "PaymentNotFoundError";
  }
}

export class ExpenseNotFoundError extends Error {
  constructor(id: string) {
    super(`No expense with id ${id}.`);
    this.name = "ExpenseNotFoundError";
  }
}

/** `YYYY-MM-DD` to the UTC midnight a `@db.Date` column round-trips as. */
function toDateColumn(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/**
 * Locks an order and reads what it owes.
 *
 * The lock is the point: reading the balance and then inserting a payment is a
 * read-modify-write, and without it two people settling the same order at once
 * both see the same outstanding figure and both pass the overpayment check.
 */
async function lockAndReadBalance(
  tx: Db,
  orderId: string,
): Promise<{
  status: OrderStatus;
  orderNumber: string;
  salesDocumentId: string | null;
  documentVoided: boolean;
  balance: Balance;
}> {
  const locked = await tx.$queryRaw<
    { id: string; status: OrderStatus; order_number: string; total: string }[]
  >`SELECT id, status, order_number, total FROM orders WHERE id = ${orderId} FOR UPDATE`;

  const row = locked[0];

  if (row === undefined) {
    throw new OrderNotFoundError(orderId);
  }

  const [payments, refunds, document] = await Promise.all([
    tx.payment.findMany({
      where: { orderId, status: "COMPLETED" },
      select: { amount: true },
    }),
    tx.refund.findMany({ where: { orderId }, select: { amount: true } }),
    tx.salesDocument.findUnique({
      where: { orderId },
      select: { id: true, voidedAt: true },
    }),
  ]);

  return {
    status: row.status,
    orderNumber: row.order_number,
    salesDocumentId: document?.id ?? null,
    documentVoided: document?.voidedAt != null,
    balance: balanceOf(row.total, payments, refunds),
  };
}

/**
 * Moves an order's status after money has moved, recording the history.
 *
 * A quote that is paid becomes an order awaiting payment and then a paid one —
 * two hops, two history rows, because that is literally what happened. Jumping
 * straight from QUOTE to PAID would leave a record nobody can reconstruct.
 */
async function applyStatus(
  tx: Db,
  orderId: string,
  from: OrderStatus,
  to: OrderStatus,
  reason: string,
  userId: string,
): Promise<void> {
  const hops: OrderStatus[] =
    from === "QUOTE" && to !== "PENDING_PAYMENT"
      ? ["PENDING_PAYMENT", to]
      : [to];

  let current = from;

  for (const next of hops) {
    await tx.orderStatusHistory.create({
      data: {
        orderId,
        fromStatus: current,
        toStatus: next,
        reason,
        changedById: userId,
      },
    });

    current = next;
  }

  await tx.order.update({
    where: { id: orderId },
    data: {
      status: current,
      ...(current === "PAID" ? { placedAt: new Date() } : {}),
    },
  });
}

export type RecordedPayment = { id: string; balance: Balance };

/**
 * Records a payment against an existing order.
 *
 * This is the counterpart to the counter sale: a deposit taken last week and
 * the balance settled on collection are two payments against one order, and
 * what has been paid is always their sum.
 */
export async function recordPayment(
  orderId: string,
  input: PaymentInput,
  userId: string,
): Promise<RecordedPayment> {
  return prisma.$transaction(async (tx) => {
    const order = await lockAndReadBalance(tx, orderId);

    if (order.status === "CANCELLED" || order.status === "REFUNDED") {
      throw new FinanceError(
        "ORDER_CLOSED",
        `${order.orderNumber} is ${order.status.toLowerCase()}. Raise a new order rather than taking money against this one.`,
      );
    }

    // Throws before anything is written if the payment is not allowed.
    const amount = checkPayment(order.balance, input);

    const payment = await tx.payment.create({
      data: {
        orderId,
        salesDocumentId: order.salesDocumentId,
        method: input.method,
        amount,
        referenceNumber: input.referenceNumber ?? null,
        notes: input.notes ?? null,
        receivedById: userId,
      },
      select: { id: true, method: true, amount: true },
    });

    const after = balanceOf(
      order.balance.total,
      [{ amount: order.balance.paid }, { amount }],
      [{ amount: order.balance.refunded }],
    );

    const target = statusAfterPayment(order.status, after.settled);

    if (target !== null) {
      await applyStatus(
        tx,
        orderId,
        order.status,
        target,
        after.settled ? "Paid in full" : "Deposit received",
        userId,
      );
    }

    await writeAuditLog(tx, {
      action: "PAYMENT_RECORDED",
      entityType: "Order",
      entityId: orderId,
      userId,
      newValues: {
        paymentId: payment.id,
        method: payment.method,
        amount: payment.amount.toFixed(2),
        outstanding: after.outstanding.toFixed(2),
      },
    });

    return { id: payment.id, balance: after };
  });
}

/**
 * Voids a payment.
 *
 * For money that never arrived — a mistyped amount, a transfer that bounced.
 * Money that *did* arrive and is going back is a refund, not a void, and the
 * difference matters: a void says the payment never happened, a refund says it
 * happened and was reversed.
 */
export async function voidPayment(
  paymentId: string,
  reason: string,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, orderId: true, status: true, amount: true },
    });

    if (payment === null) {
      throw new PaymentNotFoundError(paymentId);
    }

    if (payment.status === "VOIDED") {
      throw new FinanceError(
        "INVALID_AMOUNT",
        "That payment has already been voided.",
      );
    }

    const refunded = await tx.refund.count({ where: { paymentId } });

    if (refunded > 0) {
      throw new FinanceError(
        "INVALID_AMOUNT",
        "That payment has been refunded. A refunded payment is not voided — both records stand.",
      );
    }

    await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: "VOIDED",
        voidedAt: new Date(),
        voidedReason: reason,
      },
    });

    await writeAuditLog(tx, {
      action: "PAYMENT_VOIDED",
      entityType: "Payment",
      entityId: paymentId,
      userId,
      oldValues: { amount: payment.amount.toFixed(2) },
      newValues: { reason },
    });
  });
}

export type ProcessedRefund = { id: string; refundNumber: string; balance: Balance };

/**
 * Gives money back.
 *
 * Its own record with its own number, never a change to the payment it answers
 * to. The original payment stays exactly as it was, which is the only way the
 * books can show that money came in and later went out.
 */
export async function processRefund(
  orderId: string,
  input: RefundInput,
  userId: string,
): Promise<ProcessedRefund> {
  return prisma.$transaction(async (tx) => {
    const order = await lockAndReadBalance(tx, orderId);

    if (order.salesDocumentId === null) {
      throw new FinanceError(
        "NOTHING_TO_REFUND",
        "No document has been issued for this order, so there is nothing to refund against.",
      );
    }

    // Throws before anything is written if the refund is not allowed.
    const amount = checkRefund(order.balance, input, order.documentVoided);

    const number = await issueDocumentNumber(tx, "REFUND");

    const refund = await tx.refund.create({
      data: {
        refundNumber: number.formatted,
        orderId,
        salesDocumentId: order.salesDocumentId,
        amount,
        method: input.method,
        referenceNumber: input.referenceNumber ?? null,
        reason: input.reason,
        processedById: userId,
      },
      select: { id: true, refundNumber: true, amount: true, method: true },
    });

    const after = balanceOf(
      order.balance.total,
      [{ amount: order.balance.paid }],
      [{ amount: order.balance.refunded }, { amount }],
    );

    const target = statusAfterRefund(order.status, after);

    if (target !== null) {
      await applyStatus(
        tx,
        orderId,
        order.status,
        target,
        `Refunded in full — ${input.reason}`,
        userId,
      );
    }

    await writeAuditLog(tx, {
      action: "REFUND_ISSUED",
      entityType: "Order",
      entityId: orderId,
      userId,
      newValues: {
        refundNumber: refund.refundNumber,
        method: refund.method,
        amount: refund.amount.toFixed(2),
        reason: input.reason,
        netReceived: after.netReceived.toFixed(2),
      },
    });

    return {
      id: refund.id,
      refundNumber: refund.refundNumber,
      balance: after,
    };
  });
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

function toExpenseColumns(input: ExpenseInput) {
  return {
    category: input.category,
    expenseDate: toDateColumn(input.expenseDate),
    payee: input.payee,
    amount: input.amount as string,
    method: input.method,
    referenceNumber: input.referenceNumber ?? null,
    description: input.description ?? null,
    supplierId: input.supplierId ?? null,
  };
}

export async function createExpense(
  input: ExpenseInput,
  userId: string,
): Promise<{ id: string; expenseNumber: string }> {
  return prisma.$transaction(async (tx) => {
    const number = await issueDocumentNumber(tx, "EXPENSE");

    const created = await tx.expense.create({
      data: {
        ...toExpenseColumns(input),
        expenseNumber: number.formatted,
        createdById: userId,
      },
      select: {
        id: true,
        expenseNumber: true,
        category: true,
        payee: true,
        amount: true,
      },
    });

    await writeAuditLog(tx, {
      action: "EXPENSE_CHANGED",
      entityType: "Expense",
      entityId: created.id,
      userId,
      newValues: { ...created, amount: created.amount.toFixed(2) },
    });

    return { id: created.id, expenseNumber: created.expenseNumber };
  });
}

/**
 * Corrects an expense.
 *
 * Edited rather than deleted-and-retyped: an expense that was recorded and then
 * vanished is a hole in the books, and the audit record carries the before and
 * after so the correction itself is visible.
 */
export async function updateExpense(
  id: string,
  input: ExpenseInput,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.expense.findUnique({
      where: { id },
      select: {
        id: true,
        expenseNumber: true,
        category: true,
        expenseDate: true,
        payee: true,
        amount: true,
        method: true,
      },
    });

    if (existing === null) {
      throw new ExpenseNotFoundError(id);
    }

    const updated = await tx.expense.update({
      where: { id },
      data: toExpenseColumns(input),
      select: {
        id: true,
        expenseNumber: true,
        category: true,
        expenseDate: true,
        payee: true,
        amount: true,
        method: true,
      },
    });

    await writeAuditLog(tx, {
      action: "EXPENSE_CHANGED",
      entityType: "Expense",
      entityId: id,
      userId,
      oldValues: { ...existing, amount: existing.amount.toFixed(2) },
      newValues: { ...updated, amount: updated.amount.toFixed(2) },
    });
  });
}

export { FinanceError } from "./settlement";
export type { Balance, FinanceErrorCode } from "./settlement";
