import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { OrderSource, OrderStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import { ORDER_STATUSES, ORDER_SOURCES } from "@/validations/order";

import { PRODUCTION_STATUSES } from "./status";

/**
 * Order reads.
 *
 * No "amount paid" or "balance" appears here. What has been paid is the sum of
 * the payments against an order, and there are no payments yet — a zero shown
 * as a balance would look like a real figure, which is the one thing the
 * dashboard rule in this codebase forbids.
 */

export type OrderListParams = {
  search: string;
  status: OrderStatus | null;
  source: OrderSource | null;
  customerId: string | null;
  /** Only orders that are neither completed, cancelled nor refunded. */
  openOnly: boolean;
};

export function parseOrderParams(
  raw: Record<string, string | string[] | undefined>,
): OrderListParams {
  const value = (key: string): string | undefined => {
    const found = raw[key];

    return Array.isArray(found) ? found[0] : found;
  };

  const status = value("status");
  const source = value("source");
  const customerId = value("customer");

  return {
    search: (value("q") ?? "").trim().slice(0, 100),
    status:
      status !== undefined && (ORDER_STATUSES as readonly string[]).includes(status)
        ? (status as OrderStatus)
        : null,
    source:
      source !== undefined && (ORDER_SOURCES as readonly string[]).includes(source)
        ? (source as OrderSource)
        : null,
    customerId: customerId !== undefined && customerId !== "" ? customerId : null,
    openOnly: value("open") === "1",
  };
}

function whereFor(params: OrderListParams): Prisma.OrderWhereInput {
  const where: Prisma.OrderWhereInput = {};

  if (params.status !== null) {
    where.status = params.status;
  } else if (params.openOnly) {
    where.status = { notIn: ["COMPLETED", "CANCELLED", "REFUNDED"] };
  }

  if (params.source !== null) {
    where.source = params.source;
  }

  if (params.customerId !== null) {
    where.customerId = params.customerId;
  }

  if (params.search !== "") {
    const contains = { contains: params.search, mode: "insensitive" } as const;

    where.OR = [
      { orderNumber: contains },
      { customer: { companyName: contains } },
      { customer: { firstName: contains } },
      { customer: { lastName: contains } },
      { customer: { customerCode: contains } },
    ];
  }

  return where;
}

export async function listOrders(params: OrderListParams) {
  return prisma.order.findMany({
    where: whereFor(params),
    orderBy: [{ createdAt: "desc" }],
    take: 200,
    select: {
      id: true,
      orderNumber: true,
      status: true,
      source: true,
      priority: true,
      dueDate: true,
      total: true,
      createdAt: true,
      customer: {
        select: {
          id: true,
          customerCode: true,
          firstName: true,
          lastName: true,
          companyName: true,
        },
      },
      assignedTo: { select: { id: true, name: true } },
      _count: { select: { items: true } },
    },
  });
}

export async function getOrder(id: string) {
  return prisma.order.findUnique({
    where: { id },
    include: {
      customer: {
        select: {
          id: true,
          customerCode: true,
          firstName: true,
          lastName: true,
          companyName: true,
          email: true,
          phone: true,
        },
      },
      assignedTo: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      items: { orderBy: { sortOrder: "asc" } },
      salesDocument: {
        select: {
          id: true,
          documentNumber: true,
          documentType: true,
          voidedAt: true,
          buyerName: true,
          buyerPhone: true,
        },
      },
      payments: {
        where: { status: "COMPLETED" },
        orderBy: { receivedAt: "asc" },
        select: {
          id: true,
          method: true,
          amount: true,
          referenceNumber: true,
          receivedAt: true,
        },
      },
      refunds: {
        orderBy: { processedAt: "asc" },
        select: {
          id: true,
          refundNumber: true,
          amount: true,
          method: true,
          reason: true,
        },
      },
      history: {
        orderBy: { changedAt: "desc" },
        include: { changedBy: { select: { name: true } } },
      },
    },
  });
}

/**
 * The production board, grouped by status.
 *
 * One query, grouped in memory: the board shows work in progress, which is a
 * small set, and a query per column would be six round trips for a page that
 * has to feel instant on a shop floor.
 */
export async function getProductionBoard() {
  const orders = await prisma.order.findMany({
    where: { status: { in: [...PRODUCTION_STATUSES] } },
    orderBy: [
      // Rush first, then by due date with undated work last, then oldest first
      // — the order someone standing at the machine would pick jobs in.
      { priority: "desc" },
      { dueDate: { sort: "asc", nulls: "last" } },
      { createdAt: "asc" },
    ],
    select: {
      id: true,
      orderNumber: true,
      status: true,
      priority: true,
      dueDate: true,
      total: true,
      customer: {
        select: { firstName: true, lastName: true, companyName: true },
      },
      assignedTo: { select: { name: true } },
      items: {
        orderBy: { sortOrder: "asc" },
        take: 3,
        select: { productName: true, quantity: true },
      },
      _count: { select: { items: true } },
    },
  });

  return PRODUCTION_STATUSES.map((status) => ({
    status,
    orders: orders.filter((order) => order.status === status),
  }));
}

/** Counts per status, for the dashboard. Only statuses with work in them. */
export async function countOrdersByStatus(): Promise<
  { status: OrderStatus; count: number }[]
> {
  const rows = await prisma.order.groupBy({
    by: ["status"],
    _count: { _all: true },
    orderBy: { status: "asc" },
  });

  return rows.map((row) => ({ status: row.status, count: row._count._all }));
}

/** Orders still live. Drives the dashboard tile. */
export async function countOpenOrders(): Promise<number> {
  return prisma.order.count({
    where: { status: { notIn: ["COMPLETED", "CANCELLED", "REFUNDED"] } },
  });
}

/** Staff who can be assigned work. Active users only. */
export async function listAssignableUsers() {
  return prisma.user.findMany({
    where: { status: "ACTIVE" },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}
