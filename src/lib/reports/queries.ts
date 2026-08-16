import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { roundMoney } from "@/lib/money";

import {
  estimateProfit,
  groupAmounts,
  summariseCollections,
  summariseExpenses,
  summariseSales,
  type ProfitEstimate,
} from "./aggregate";
import type { ReportRange } from "./range";

/**
 * Report reads.
 *
 * The basis of each figure is fixed here and stated on the screen, because the
 * same period answers differently depending on the question:
 *
 *   - **Sales** come from the documents *issued* in the period, voided ones
 *     excluded. That is what was sold.
 *   - **Collections** come from the payments *received* in the period, voided
 *     ones excluded, less refunds processed in it. That is what moved.
 *
 * A deposit taken in July against a job invoiced in August belongs to July's
 * collections and August's sales, and a report that blurs the two is how a shop
 * convinces itself it is doing better or worse than it is.
 */

export type SalesReport = Awaited<ReturnType<typeof getSalesReport>>;

export async function getSalesReport(range: ReportRange) {
  const window = { gte: range.start, lt: range.end };

  const documents = await prisma.salesDocument.findMany({
    // A voided document is a sale that did not happen. Counting it would
    // overstate both revenue and the percentage tax due on it.
    where: { issuedAt: window, voidedAt: null },
    select: {
      id: true,
      subtotal: true,
      discountTotal: true,
      taxTotal: true,
      total: true,
      order: {
        select: {
          source: true,
          items: {
            select: {
              productId: true,
              productName: true,
              quantity: true,
              netAmount: true,
              taxCategory: true,
              billableUnits: true,
            },
          },
        },
      },
    },
  });

  const items = documents.flatMap((document) => document.order.items);

  return {
    summary: summariseSales(documents),
    bySource: groupAmounts(
      documents,
      (document) => document.order.source,
      (document) => document.total,
    ),
    byTaxCategory: groupAmounts(
      items,
      (item) => item.taxCategory,
      (item) => item.netAmount,
    ),
    topProducts: groupAmounts(
      items,
      (item) => item.productName,
      (item) => item.netAmount,
    ).slice(0, 10),
    documentIds: documents.map((document) => document.id),
  };
}

export async function getCollectionsReport(range: ReportRange) {
  const [payments, refunds] = await Promise.all([
    prisma.payment.findMany({
      where: {
        receivedAt: { gte: range.start, lt: range.end },
        status: "COMPLETED",
      },
      select: { method: true, amount: true },
    }),
    prisma.refund.findMany({
      where: { processedAt: { gte: range.start, lt: range.end } },
      select: { method: true, amount: true },
    }),
  ]);

  return summariseCollections(payments, refunds);
}

export async function getExpensesReport(range: ReportRange) {
  // `expenseDate` is a DATE column holding a Manila calendar day as a UTC
  // midnight, so it is compared against the range's calendar days rather than
  // against its instants.
  const expenses = await prisma.expense.findMany({
    where: {
      expenseDate: {
        gte: new Date(`${range.startDate}T00:00:00.000Z`),
        lte: new Date(`${range.endDate}T00:00:00.000Z`),
      },
    },
    select: { category: true, method: true, amount: true },
  });

  return summariseExpenses(expenses);
}

/**
 * Catalogue cost of what was sold in the period.
 *
 * An order line snapshots the price it charged but not the cost it consumed, so
 * this reaches back to the effective-dated `ProductPrice` for the cost that
 * applied on the day of the sale. That makes it an estimate, and the caller is
 * expected to label it as one — see `estimateProfit`.
 *
 * `costIncomplete` is set when any sold line had no cost recorded, because then
 * the figure is a floor rather than an estimate and the screen has to say so.
 */
async function getCostOfSales(
  range: ReportRange,
): Promise<{ cost: Prisma.Decimal; incomplete: boolean }> {
  const documents = await prisma.salesDocument.findMany({
    where: { issuedAt: { gte: range.start, lt: range.end }, voidedAt: null },
    select: {
      issuedAt: true,
      order: {
        select: {
          items: {
            select: {
              productId: true,
              quantity: true,
              billableUnits: true,
            },
          },
        },
      },
    },
  });

  const productIds = [
    ...new Set(
      documents.flatMap((document) =>
        document.order.items
          .map((item) => item.productId)
          .filter((id): id is string => id !== null),
      ),
    ),
  ];

  if (productIds.length === 0) {
    return { cost: new Prisma.Decimal(0), incomplete: documents.length > 0 };
  }

  const prices = await prisma.productPrice.findMany({
    where: { productId: { in: productIds } },
    orderBy: { effectiveFrom: "desc" },
    select: {
      productId: true,
      cost: true,
      effectiveFrom: true,
      effectiveTo: true,
    },
  });

  let cost = new Prisma.Decimal(0);
  let incomplete = false;

  for (const document of documents) {
    for (const item of document.order.items) {
      if (item.productId === null) {
        incomplete = true;
        continue;
      }

      // The price row in force on the day of the sale — newest-first, so the
      // first match wins, exactly as `getProductPriceAt` resolves it.
      const price = prices.find(
        (row) =>
          row.productId === item.productId &&
          row.effectiveFrom <= document.issuedAt &&
          (row.effectiveTo === null || row.effectiveTo > document.issuedAt),
      );

      if (price?.cost == null) {
        incomplete = true;
        continue;
      }

      // Mirrors how the line was priced: round the per-item figure, then
      // multiply by quantity.
      cost = cost.plus(
        roundMoney(price.cost.times(item.billableUnits)).times(item.quantity),
      );
    }
  }

  return { cost, incomplete };
}

export type FullReport = {
  sales: SalesReport;
  collections: Awaited<ReturnType<typeof getCollectionsReport>>;
  expenses: Awaited<ReturnType<typeof getExpensesReport>>;
  profit: ProfitEstimate;
};

export async function getReport(range: ReportRange): Promise<FullReport> {
  const [sales, collections, expenses, cost] = await Promise.all([
    getSalesReport(range),
    getCollectionsReport(range),
    getExpensesReport(range),
    getCostOfSales(range),
  ]);

  return {
    sales,
    collections,
    expenses,
    profit: estimateProfit(
      sales.summary.net,
      cost.cost,
      expenses.total,
      cost.incomplete,
    ),
  };
}
