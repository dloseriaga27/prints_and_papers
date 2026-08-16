import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { manilaDayRange } from "@/lib/tax/periods";

/** Reads for the point of sale and the documents it issues. */

export async function getSalesDocument(id: string) {
  return prisma.salesDocument.findUnique({
    where: { id },
    include: {
      customer: {
        select: {
          id: true,
          customerCode: true,
          firstName: true,
          lastName: true,
          companyName: true,
          tin: true,
          branchCode: true,
          addressLine1: true,
          addressLine2: true,
          barangay: true,
          city: true,
          province: true,
        },
      },
      order: {
        select: {
          id: true,
          orderNumber: true,
          status: true,
          items: { orderBy: { sortOrder: "asc" } },
        },
      },
      payments: { orderBy: { receivedAt: "asc" } },
      createdBy: { select: { name: true } },
      voidedBy: { select: { name: true } },
    },
  });
}

export type SalesListParams = {
  search: string;
  /** Only documents issued today, in Manila terms. */
  todayOnly: boolean;
};

export function parseSalesParams(
  raw: Record<string, string | string[] | undefined>,
): SalesListParams {
  const value = (key: string): string | undefined => {
    const found = raw[key];

    return Array.isArray(found) ? found[0] : found;
  };

  return {
    search: (value("q") ?? "").trim().slice(0, 100),
    todayOnly: value("today") === "1",
  };
}

export async function listSalesDocuments(
  params: SalesListParams,
  at: Date = new Date(),
) {
  const where: Prisma.SalesDocumentWhereInput = {};

  if (params.todayOnly) {
    const { start, end } = manilaDayRange(at);

    where.issuedAt = { gte: start, lt: end };
  }

  if (params.search !== "") {
    const contains = { contains: params.search, mode: "insensitive" } as const;

    where.OR = [
      { documentNumber: contains },
      { order: { orderNumber: contains } },
      // A walk-in who gave a name is findable by it, even though no customer
      // record carries that name.
      { buyerName: contains },
      { buyerPhone: contains },
      { customer: { companyName: contains } },
      { customer: { firstName: contains } },
      { customer: { lastName: contains } },
    ];
  }

  return prisma.salesDocument.findMany({
    where,
    orderBy: [{ issuedAt: "desc" }],
    take: 200,
    select: {
      id: true,
      documentNumber: true,
      documentType: true,
      issuedAt: true,
      total: true,
      voidedAt: true,
      buyerName: true,
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          companyName: true,
        },
      },
      order: { select: { id: true, orderNumber: true } },
      payments: { select: { method: true, amount: true, status: true } },
    },
  });
}

/**
 * Today's takings, by method.
 *
 * Voided payments are excluded: a voided payment is money that is not in the
 * drawer, and a till figure that includes it will not reconcile.
 */
export async function takingsToday(at: Date = new Date()) {
  const { start, end } = manilaDayRange(at);

  const rows = await prisma.payment.groupBy({
    by: ["method"],
    where: {
      status: "COMPLETED",
      receivedAt: { gte: start, lt: end },
    },
    _sum: { amount: true },
    _count: { _all: true },
    orderBy: { method: "asc" },
  });

  return rows.map((row) => ({
    method: row.method,
    amount: row._sum.amount ?? new Prisma.Decimal(0),
    count: row._count._all,
  }));
}

/**
 * The customer a walk-in sale is recorded against.
 *
 * Seeded rather than invented per sale: every sale needs a customer for the
 * document, and creating a throwaway customer row per counter sale would fill
 * the customer list with noise nobody can use.
 */
export async function getWalkInCustomer() {
  return prisma.customer.findFirst({
    where: { type: "WALK_IN", status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { id: true, customerCode: true, companyName: true },
  });
}
