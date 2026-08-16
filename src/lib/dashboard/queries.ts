import "server-only";

import { connection } from "next/server";

import type { OrderStatus, SalesDocumentType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import {
  isIssuingBlocked,
  isSupplementary,
} from "@/lib/documents/sales-document";
import { countLowStock } from "@/lib/inventory/queries";
import {
  countOpenOrders,
  countOrdersByStatus,
} from "@/lib/orders/queries";
import { isInProduction } from "@/lib/orders/status";
import { countOpenPurchaseOrders } from "@/lib/purchasing/queries";
import {
  formatDate,
  manilaCalendarDate,
  nextWorkingDay,
  periodContaining,
} from "@/lib/tax/periods";

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Dashboard reads.
 *
 * Every figure here comes from a table that actually exists. Sales, orders and
 * revenue are absent on purpose — those modules are not built, and a dashboard
 * that shows a confident zero for revenue is worse than one that says the
 * module is missing.
 */

/** A month bucket in the activity chart. Both series are plain counts. */
export type ActivityPoint = {
  /** `YYYY-MM`, used as the series key. */
  month: string;
  /** Short label for the axis, e.g. "Mar". */
  label: string;
  customers: number;
  products: number;
};

/** Change against the previous month, for the trend chip on a stat tile. */
export type Trend = {
  current: number;
  previous: number;
  /** Whole percent. `null` when the previous month was zero — no baseline. */
  percent: number | null;
  direction: "up" | "down" | "flat";
};

function trendOf(current: number, previous: number): Trend {
  const direction =
    current === previous ? "flat" : current > previous ? "up" : "down";

  return {
    current,
    previous,
    // A jump from zero is not "+100%", it is a first. Say nothing instead.
    percent:
      previous === 0
        ? null
        : Math.round(((current - previous) / previous) * 100),
    direction,
  };
}

export type DashboardSummary = {
  customers: { total: number; active: number; addedThisMonth: number };
  products: { total: number; active: number; withoutPrice: number };
  categories: { total: number };
  materials: { total: number; active: number; lowStock: number };
  purchasing: { suppliers: number; openOrders: number };
  orders: {
    total: number;
    open: number;
    inProduction: number;
    byStatus: { status: OrderStatus; count: number }[];
  };
  activity: ActivityPoint[];
  customerTrend: Trend;
  productTrend: Trend;
  customersByType: { type: string; count: number }[];
  productsByCategory: { category: string; count: number }[];
  recentCustomers: {
    id: string;
    customerCode: string;
    name: string;
    createdAt: Date;
  }[];
  recentProducts: {
    id: string;
    sku: string;
    name: string;
    createdAt: Date;
  }[];
};

export async function getDashboardSummary(
  at?: Date,
): Promise<DashboardSummary> {
  // "What month is it" is a request-time answer. Under Cache Components,
  // reading the clock during a prerender is an error unless the read is marked
  // dynamic first — and because the header calls into this module, without it
  // every route in the dashboard group fails to prerender, not just this page.
  await connection();

  const now = at ?? new Date();
  const thisMonth = periodContaining("MONTHLY", now);
  const monthStart = thisMonth.startDate;

  // Six buckets ending with the current month.
  const months = Array.from({ length: 6 }, (_, index) => {
    const offset = 5 - index;
    const zeroBased = thisMonth.year * 12 + (thisMonth.sequence - 1) - offset;
    const year = Math.floor(zeroBased / 12);
    const month = (zeroBased % 12) + 1;

    return { year, month, key: `${year}-${String(month).padStart(2, "0")}` };
  });

  const windowStart = periodContaining(
    "MONTHLY",
    new Date(
      Date.UTC(months[0]?.year ?? thisMonth.year, (months[0]?.month ?? 1) - 1, 2),
    ),
  ).startDate;

  const [
    customerTotal,
    customerActive,
    customerThisMonth,
    productTotal,
    productActive,
    categoryTotal,
    recentCustomers,
    recentProducts,
    pricedProductIds,
    materialTotal,
    materialActive,
    supplierActive,
  ] = await prisma.$transaction([
    prisma.customer.count({ where: { status: { not: "ARCHIVED" } } }),
    prisma.customer.count({ where: { status: "ACTIVE" } }),
    prisma.customer.count({ where: { createdAt: { gte: monthStart } } }),
    prisma.product.count(),
    prisma.product.count({ where: { isActive: true } }),
    prisma.category.count({ where: { isActive: true } }),
    prisma.customer.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        customerCode: true,
        firstName: true,
        lastName: true,
        companyName: true,
        createdAt: true,
      },
    }),
    prisma.product.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, sku: true, name: true, createdAt: true },
    }),
    // A product with no price in force cannot be quoted — worth surfacing.
    prisma.productPrice.findMany({
      where: { effectiveTo: null },
      select: { productId: true },
      distinct: ["productId"],
    }),
    prisma.material.count(),
    prisma.material.count({ where: { isActive: true } }),
    prisma.supplier.count({ where: { isActive: true } }),
  ]);

  // Not a column: low stock is decided by summing each material's ledger, so it
  // cannot be answered by a `count` alongside the rest.
  const [lowStock, openPurchaseOrders, ordersByStatus, openOrders] =
    await Promise.all([
      countLowStock(),
      countOpenPurchaseOrders(),
      countOrdersByStatus(),
      countOpenOrders(),
    ]);

  const orderTotal = ordersByStatus.reduce((sum, row) => sum + row.count, 0);
  const inProduction = ordersByStatus
    .filter((row) => isInProduction(row.status))
    .reduce((sum, row) => sum + row.count, 0);

  /*
   * The two groupBy calls sit outside the transaction above: inside a
   * `$transaction([...])` array Prisma widens their `_count` type to a union
   * and the result stops being usable without a cast. A dashboard does not need
   * cross-query snapshot consistency, so this is the cheaper trade.
   *
   * `orderBy` is required by groupBy even though the results are re-sorted here.
   */
  /*
   * The activity series is bucketed in JavaScript from raw timestamps rather
   * than with `date_trunc`, because the bucket must be a *Manila* month: a
   * record created at 08:00 on the 1st Manila time is 16:00 on the last day of
   * the previous month in UTC, and SQL would file it under the wrong month.
   *
   * It reads only the window shown, but this does not scale forever — move to a
   * grouped query with an explicit timezone once these tables are large.
   */
  const [customerDates, productDates] = await Promise.all([
    prisma.customer.findMany({
      where: { createdAt: { gte: windowStart } },
      select: { createdAt: true },
    }),
    prisma.product.findMany({
      where: { createdAt: { gte: windowStart } },
      select: { createdAt: true },
    }),
  ]);

  function bucket(rows: { createdAt: Date }[]): Map<string, number> {
    const counts = new Map<string, number>();

    for (const row of rows) {
      const { year, month } = manilaCalendarDate(row.createdAt);
      const key = `${year}-${String(month).padStart(2, "0")}`;

      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    return counts;
  }

  const customerBuckets = bucket(customerDates);
  const productBuckets = bucket(productDates);

  const activity: ActivityPoint[] = months.map((entry) => ({
    month: entry.key,
    label: MONTH_LABELS[entry.month - 1] ?? entry.key,
    customers: customerBuckets.get(entry.key) ?? 0,
    products: productBuckets.get(entry.key) ?? 0,
  }));

  const currentKey = months[months.length - 1]?.key ?? "";
  const previousKey = months[months.length - 2]?.key ?? "";

  const [byType, byCategory, categories] = await Promise.all([
    prisma.customer.groupBy({
      by: ["type"],
      where: { status: { not: "ARCHIVED" } },
      _count: { _all: true },
      orderBy: { type: "asc" },
    }),
    prisma.product.groupBy({
      by: ["categoryId"],
      where: { isActive: true },
      _count: { _all: true },
      orderBy: { categoryId: "asc" },
    }),
    prisma.category.findMany({ select: { id: true, name: true } }),
  ]);

  const categoryName = new Map(categories.map((row) => [row.id, row.name]));

  return {
    customers: {
      total: customerTotal,
      active: customerActive,
      addedThisMonth: customerThisMonth,
    },
    products: {
      total: productTotal,
      active: productActive,
      withoutPrice: Math.max(0, productTotal - pricedProductIds.length),
    },
    categories: { total: categoryTotal },
    materials: {
      total: materialTotal,
      active: materialActive,
      lowStock,
    },
    purchasing: { suppliers: supplierActive, openOrders: openPurchaseOrders },
    orders: {
      total: orderTotal,
      open: openOrders,
      inProduction,
      byStatus: ordersByStatus,
    },
    activity,
    customerTrend: trendOf(
      customerBuckets.get(currentKey) ?? 0,
      customerBuckets.get(previousKey) ?? 0,
    ),
    productTrend: trendOf(
      productBuckets.get(currentKey) ?? 0,
      productBuckets.get(previousKey) ?? 0,
    ),
    customersByType: byType
      .map((row) => ({ type: row.type, count: row._count._all }))
      .sort((a, b) => b.count - a.count),
    productsByCategory: byCategory
      .map((row) => ({
        category:
          row.categoryId === null
            ? "Uncategorised"
            : (categoryName.get(row.categoryId) ?? "Uncategorised"),
        count: row._count._all,
      }))
      .sort((a, b) => b.count - a.count),
    recentCustomers: recentCustomers.map((customer) => ({
      id: customer.id,
      customerCode: customer.customerCode,
      name:
        customer.companyName ??
        [customer.firstName, customer.lastName]
          .filter((part): part is string => part !== null && part !== "")
          .join(" ") ??
        "Unnamed",
      createdAt: customer.createdAt,
    })),
    recentProducts,
  };
}

export type ComplianceSnapshot = {
  registration: string | null;
  percentageTaxRate: string | null;
  quarter: { label: string; endDate: Date } | null;
  deadline: { statutory: Date; observed: Date; daysAway: number } | null;
  /** What the business issues to customers today. */
  salesDocument: SalesDocumentType | null;
  /** `true` while that document is supplementary, not a BIR sales invoice. */
  supplementaryDocumentInUse: boolean;
  /** `true` when the configured document cannot be issued at all yet. */
  invoiceNumberingBlocked: boolean;
};

/**
 * The compliance strip.
 *
 * The filing deadline is the one genuinely time-sensitive number the system can
 * compute today, so it earns a place on the dashboard.
 */
export async function getComplianceSnapshot(
  at?: Date,
): Promise<ComplianceSnapshot> {
  // See `getDashboardSummary` — the header renders this on every dashboard
  // route, so the clock read has to be marked request-time or none of them
  // prerender.
  await connection();

  const now = at ?? new Date();
  const on = new Date(`${formatDate(now)}T00:00:00.000Z`);

  const [configuration, rate, invoiceSequence] = await Promise.all([
    prisma.taxConfiguration.findFirst({
      where: {
        effectiveFrom: { lte: on },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: on } }],
      },
      orderBy: { effectiveFrom: "desc" },
      select: {
        registrationType: true,
        invoiceAuthorisation: true,
        salesDocument: true,
      },
    }),
    prisma.taxRate.findFirst({
      where: {
        kind: "PERCENTAGE_TAX",
        effectiveFrom: { lte: on },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: on } }],
      },
      orderBy: { effectiveFrom: "desc" },
      select: { rate: true },
    }),
    prisma.documentSequence.findUnique({
      where: { documentType: "SALES_INVOICE" },
      select: { rangeStart: true, rangeEnd: true },
    }),
  ]);

  const current = periodContaining("QUARTERLY", now);

  const period = await prisma.taxPeriod.findUnique({
    where: {
      kind_year_sequence: {
        kind: "QUARTERLY",
        year: current.year,
        sequence: current.sequence,
      },
    },
    select: { filingDeadline: true, endDate: true },
  });

  const statutory = period?.filingDeadline ?? null;
  const observed = statutory === null ? null : nextWorkingDay(statutory);

  // Falls back to the primary document, matching `issueSalesDocumentNumber`:
  // with no configuration the safe answer is "an invoice you cannot yet issue",
  // not "an acknowledgement receipt you can".
  const salesDocument = configuration?.salesDocument ?? "SALES_INVOICE";

  return {
    registration: configuration?.registrationType ?? null,
    percentageTaxRate: rate?.rate.toFixed(2) ?? null,
    quarter:
      period === null
        ? null
        : {
            label: `${current.year} Q${current.sequence}`,
            endDate: period.endDate,
          },
    deadline:
      statutory === null || observed === null
        ? null
        : {
            statutory,
            observed,
            daysAway: Math.ceil(
              (observed.getTime() - on.getTime()) / 86_400_000,
            ),
          },
    salesDocument: configuration?.salesDocument ?? null,
    supplementaryDocumentInUse: isSupplementary(salesDocument),
    invoiceNumberingBlocked: isIssuingBlocked(
      salesDocument,
      configuration?.invoiceAuthorisation ?? null,
      invoiceSequence,
    ),
  };
}
