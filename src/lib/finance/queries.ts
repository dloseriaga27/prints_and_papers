import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { ExpenseCategory, PaymentMethod } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { manilaDayRange } from "@/lib/tax/periods";
import { EXPENSE_CATEGORIES } from "@/validations/finance";
import { PAYMENT_METHODS } from "@/validations/pos";

/** Finance reads: what came in, what went back out, and what was spent. */

// ---------------------------------------------------------------------------
// Payments and refunds
// ---------------------------------------------------------------------------

export type PaymentListParams = {
  search: string;
  method: PaymentMethod | null;
  todayOnly: boolean;
};

export function parsePaymentParams(
  raw: Record<string, string | string[] | undefined>,
): PaymentListParams {
  const value = (key: string): string | undefined => {
    const found = raw[key];

    return Array.isArray(found) ? found[0] : found;
  };

  const method = value("method");

  return {
    search: (value("q") ?? "").trim().slice(0, 100),
    method:
      method !== undefined && (PAYMENT_METHODS as readonly string[]).includes(method)
        ? (method as PaymentMethod)
        : null,
    todayOnly: value("today") === "1",
  };
}

export async function listPayments(
  params: PaymentListParams,
  at: Date = new Date(),
) {
  const where: Prisma.PaymentWhereInput = {};

  if (params.method !== null) {
    where.method = params.method;
  }

  if (params.todayOnly) {
    const { start, end } = manilaDayRange(at);

    where.receivedAt = { gte: start, lt: end };
  }

  if (params.search !== "") {
    const contains = { contains: params.search, mode: "insensitive" } as const;

    where.OR = [
      { referenceNumber: contains },
      { order: { orderNumber: contains } },
      { salesDocument: { documentNumber: contains } },
      { salesDocument: { buyerName: contains } },
      { order: { customer: { companyName: contains } } },
      { order: { customer: { firstName: contains } } },
      { order: { customer: { lastName: contains } } },
    ];
  }

  return prisma.payment.findMany({
    where,
    orderBy: [{ receivedAt: "desc" }],
    take: 200,
    select: {
      id: true,
      method: true,
      amount: true,
      referenceNumber: true,
      status: true,
      receivedAt: true,
      voidedReason: true,
      order: {
        select: {
          id: true,
          orderNumber: true,
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              companyName: true,
            },
          },
        },
      },
      salesDocument: {
        select: { id: true, documentNumber: true, buyerName: true },
      },
      receivedBy: { select: { name: true } },
    },
  });
}

export async function listRefunds(at: Date = new Date(), todayOnly = false) {
  const where: Prisma.RefundWhereInput = {};

  if (todayOnly) {
    const { start, end } = manilaDayRange(at);

    where.processedAt = { gte: start, lt: end };
  }

  return prisma.refund.findMany({
    where,
    orderBy: [{ processedAt: "desc" }],
    take: 200,
    select: {
      id: true,
      refundNumber: true,
      amount: true,
      method: true,
      referenceNumber: true,
      reason: true,
      processedAt: true,
      order: { select: { id: true, orderNumber: true } },
      salesDocument: { select: { id: true, documentNumber: true } },
      processedBy: { select: { name: true } },
    },
  });
}

/**
 * Orders with money still owing.
 *
 * The beginnings of accounts receivable (PROJECT_SPEC.md §25). Aging is not
 * computed yet — it needs a due date per invoice, which the sales document does
 * not carry — so this reports what is owed, not how late it is.
 */
export async function listReceivables() {
  const orders = await prisma.order.findMany({
    where: { status: { notIn: ["QUOTE", "CANCELLED", "REFUNDED"] } },
    orderBy: [{ createdAt: "asc" }],
    take: 200,
    select: {
      id: true,
      orderNumber: true,
      status: true,
      total: true,
      createdAt: true,
      dueDate: true,
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          companyName: true,
        },
      },
      payments: {
        where: { status: "COMPLETED" },
        select: { amount: true },
      },
      refunds: { select: { amount: true } },
      salesDocument: { select: { id: true, documentNumber: true } },
    },
  });

  return orders
    .map((order) => {
      const paid = order.payments.reduce(
        (sum, payment) => sum.plus(payment.amount),
        new Prisma.Decimal(0),
      );
      const refunded = order.refunds.reduce(
        (sum, refund) => sum.plus(refund.amount),
        new Prisma.Decimal(0),
      );
      const outstanding = order.total.minus(paid).plus(refunded);

      return { ...order, paid, refunded, outstanding };
    })
    .filter((order) => order.outstanding.greaterThan(0));
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export type ExpenseListParams = {
  search: string;
  category: ExpenseCategory | null;
  from: string | null;
  to: string | null;
};

export function parseExpenseParams(
  raw: Record<string, string | string[] | undefined>,
): ExpenseListParams {
  const value = (key: string): string | undefined => {
    const found = raw[key];

    return Array.isArray(found) ? found[0] : found;
  };

  const category = value("category");
  const isDate = (candidate: string | undefined): candidate is string =>
    candidate !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(candidate);

  return {
    search: (value("q") ?? "").trim().slice(0, 100),
    category:
      category !== undefined &&
      (EXPENSE_CATEGORIES as readonly string[]).includes(category)
        ? (category as ExpenseCategory)
        : null,
    from: isDate(value("from")) ? value("from") ?? null : null,
    to: isDate(value("to")) ? value("to") ?? null : null,
  };
}

export async function listExpenses(params: ExpenseListParams) {
  const where: Prisma.ExpenseWhereInput = {};

  if (params.category !== null) {
    where.category = params.category;
  }

  if (params.from !== null || params.to !== null) {
    where.expenseDate = {
      ...(params.from === null
        ? {}
        : { gte: new Date(`${params.from}T00:00:00.000Z`) }),
      ...(params.to === null
        ? {}
        : { lte: new Date(`${params.to}T00:00:00.000Z`) }),
    };
  }

  if (params.search !== "") {
    const contains = { contains: params.search, mode: "insensitive" } as const;

    where.OR = [
      { expenseNumber: contains },
      { payee: contains },
      { description: contains },
      { referenceNumber: contains },
    ];
  }

  return prisma.expense.findMany({
    where,
    orderBy: [{ expenseDate: "desc" }, { expenseNumber: "desc" }],
    take: 200,
    select: {
      id: true,
      expenseNumber: true,
      category: true,
      expenseDate: true,
      payee: true,
      amount: true,
      method: true,
      referenceNumber: true,
      supplier: { select: { id: true, companyName: true } },
    },
  });
}

export async function getExpense(id: string) {
  return prisma.expense.findUnique({
    where: { id },
    include: {
      supplier: { select: { id: true, companyName: true } },
      createdBy: { select: { name: true } },
    },
  });
}

/** Totals by category for the filtered set. Drives the summary strip. */
export async function expenseTotals(params: ExpenseListParams) {
  const expenses = await listExpenses(params);

  const byCategory = new Map<string, Prisma.Decimal>();

  for (const expense of expenses) {
    byCategory.set(
      expense.category,
      (byCategory.get(expense.category) ?? new Prisma.Decimal(0)).plus(
        expense.amount,
      ),
    );
  }

  return {
    total: expenses.reduce(
      (sum, expense) => sum.plus(expense.amount),
      new Prisma.Decimal(0),
    ),
    count: expenses.length,
    byCategory: [...byCategory.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount.comparedTo(a.amount)),
  };
}
