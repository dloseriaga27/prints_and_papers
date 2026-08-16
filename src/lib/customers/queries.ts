import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";

import type { CustomerListParams } from "./list-params";

/**
 * Customer reads.
 *
 * Every list query is bounded: the page size is clamped by
 * `parseCustomerListParams` before it reaches here, so a crafted URL cannot ask
 * for the whole table.
 */

/** Columns shown in the list. Deliberately narrow — notes are not needed here. */
const LIST_SELECT = {
  id: true,
  customerCode: true,
  type: true,
  firstName: true,
  lastName: true,
  companyName: true,
  contactPerson: true,
  email: true,
  phone: true,
  city: true,
  province: true,
  status: true,
  createdAt: true,
} satisfies Prisma.CustomerSelect;

export type CustomerListItem = Prisma.CustomerGetPayload<{
  select: typeof LIST_SELECT;
}>;

function buildWhere(params: CustomerListParams): Prisma.CustomerWhereInput {
  const where: Prisma.CustomerWhereInput = {};

  if (params.status !== null) {
    where.status = params.status;
  } else if (!params.includeArchived) {
    // The default view hides archived customers without deleting anything —
    // their orders and invoices still reference them.
    where.status = { not: "ARCHIVED" };
  }

  if (params.type !== null) {
    where.type = params.type;
  }

  if (params.search !== "") {
    // One box searches everything a counter staffer would recognise a customer
    // by. `insensitive` maps to ILIKE.
    const contains = { contains: params.search, mode: "insensitive" } as const;

    where.OR = [
      { customerCode: contains },
      { firstName: contains },
      { lastName: contains },
      { companyName: contains },
      { contactPerson: contains },
      { email: contains },
      { phone: contains },
      { tin: contains },
    ];
  }

  return where;
}

function buildOrderBy(
  params: CustomerListParams,
): Prisma.CustomerOrderByWithRelationInput[] {
  const direction = params.direction;

  switch (params.sort) {
    case "code":
      return [{ customerCode: direction }];
    case "type":
      return [{ type: direction }, { companyName: "asc" }, { lastName: "asc" }];
    case "createdAt":
      return [{ createdAt: direction }];
    case "name":
    default:
      // Sorting "by name" has to cope with a row named by company OR by person.
      // Ordering by both columns puts each row under whichever it has, and
      // `nulls: "last"` keeps the empty one out of the way.
      return [
        { companyName: { sort: direction, nulls: "last" } },
        { lastName: { sort: direction, nulls: "last" } },
        { firstName: { sort: direction, nulls: "last" } },
      ];
  }
}

export async function listCustomers(params: CustomerListParams): Promise<{
  customers: CustomerListItem[];
  total: number;
}> {
  const where = buildWhere(params);

  // One round trip for the page and its count, so the two cannot disagree.
  const [customers, total] = await prisma.$transaction([
    prisma.customer.findMany({
      where,
      select: LIST_SELECT,
      orderBy: buildOrderBy(params),
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    prisma.customer.count({ where }),
  ]);

  return { customers, total };
}

export async function getCustomer(id: string) {
  return prisma.customer.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
    },
  });
}

/** Counts per status, for the filter chips. Excludes nothing. */
export async function countCustomersByStatus(): Promise<
  Record<string, number>
> {
  const rows = await prisma.customer.groupBy({
    by: ["status"],
    _count: { _all: true },
  });

  return Object.fromEntries(
    rows.map((row) => [row.status, row._count._all]),
  );
}
