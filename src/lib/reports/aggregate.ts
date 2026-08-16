import { Prisma } from "@/generated/prisma/client";
import { roundMoney, sumMoney, type DecimalInput } from "@/lib/money";

/**
 * Report arithmetic.
 *
 * Pure, so the figures a business is judged on can be tested without a
 * database. Two things are deliberate throughout:
 *
 *   1. **Sales and collections are different questions.** What was sold in a
 *      period is not what was collected in it — a deposit taken in July for a
 *      job invoiced in August belongs to both, in different columns. Reports
 *      that blur the two are how a shop convinces itself it is doing better or
 *      worse than it is.
 *   2. **Estimates are labelled as such**, because the spec requires it and
 *      because a management figure presented as an accounting one is worse than
 *      no figure (PROJECT_SPEC.md §27).
 */

const ZERO = new Prisma.Decimal(0);

function decimal(value: DecimalInput): Prisma.Decimal {
  return value instanceof Prisma.Decimal ? value : new Prisma.Decimal(value);
}

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

export type SaleRow = {
  subtotal: DecimalInput;
  discountTotal: DecimalInput;
  taxTotal: DecimalInput;
  total: DecimalInput;
};

export type SalesSummary = {
  count: number;
  /** Before discount — what the price list said. */
  gross: Prisma.Decimal;
  discounts: Prisma.Decimal;
  tax: Prisma.Decimal;
  /** What was actually charged. */
  net: Prisma.Decimal;
};

/**
 * Sales for a period, from the documents issued in it.
 *
 * Voided documents must be excluded by the caller: a voided document is a sale
 * that did not happen, and counting it would overstate both revenue and the
 * percentage tax due on it.
 */
export function summariseSales(rows: readonly SaleRow[]): SalesSummary {
  return {
    count: rows.length,
    gross: sumMoney(rows.map((row) => decimal(row.subtotal))),
    discounts: sumMoney(rows.map((row) => decimal(row.discountTotal))),
    tax: sumMoney(rows.map((row) => decimal(row.taxTotal))),
    net: sumMoney(rows.map((row) => decimal(row.total))),
  };
}

export type GroupedRow<K extends string> = { key: K; amount: Prisma.Decimal; count: number };

/** Groups amounts by a key, largest first. */
export function groupAmounts<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
  amountOf: (row: T) => DecimalInput,
): GroupedRow<string>[] {
  const totals = new Map<string, { amount: Prisma.Decimal; count: number }>();

  for (const row of rows) {
    const key = keyOf(row);
    const current = totals.get(key) ?? { amount: ZERO, count: 0 };

    totals.set(key, {
      amount: current.amount.plus(decimal(amountOf(row))),
      count: current.count + 1,
    });
  }

  return [...totals.entries()]
    .map(([key, value]) => ({ key, ...value }))
    .sort((a, b) => b.amount.comparedTo(a.amount));
}

// ---------------------------------------------------------------------------
// Collections
// ---------------------------------------------------------------------------

export type CollectionsSummary = {
  received: Prisma.Decimal;
  refunded: Prisma.Decimal;
  /** Received less refunded — what the business actually kept. */
  net: Prisma.Decimal;
  byMethod: GroupedRow<string>[];
};

/**
 * Money that actually moved in the period.
 *
 * Voided payments are excluded by the caller for the same reason voided
 * documents are: that money is not in the drawer, and a figure that includes it
 * will not reconcile.
 */
export function summariseCollections(
  payments: readonly { method: string; amount: DecimalInput }[],
  refunds: readonly { method: string; amount: DecimalInput }[],
): CollectionsSummary {
  const received = sumMoney(payments.map((row) => decimal(row.amount)));
  const refunded = sumMoney(refunds.map((row) => decimal(row.amount)));

  return {
    received,
    refunded,
    net: received.minus(refunded),
    byMethod: groupAmounts(
      payments,
      (row) => row.method,
      (row) => row.amount,
    ),
  };
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export type ExpensesSummary = {
  count: number;
  total: Prisma.Decimal;
  byCategory: GroupedRow<string>[];
  byMethod: GroupedRow<string>[];
};

export function summariseExpenses(
  rows: readonly { category: string; method: string; amount: DecimalInput }[],
): ExpensesSummary {
  return {
    count: rows.length,
    total: sumMoney(rows.map((row) => decimal(row.amount))),
    byCategory: groupAmounts(
      rows,
      (row) => row.category,
      (row) => row.amount,
    ),
    byMethod: groupAmounts(
      rows,
      (row) => row.method,
      (row) => row.amount,
    ),
  };
}

// ---------------------------------------------------------------------------
// Estimated profit
// ---------------------------------------------------------------------------

export type ProfitEstimate = {
  netSales: Prisma.Decimal;
  /** Catalogue cost of what was sold. See the note below. */
  costOfSales: Prisma.Decimal;
  grossProfit: Prisma.Decimal;
  expenses: Prisma.Decimal;
  estimatedProfit: Prisma.Decimal;
  /** Margin on net sales, as a percentage. `null` when nothing was sold. */
  marginPercent: Prisma.Decimal | null;
  /** True when any line lacked a recorded cost, so cost of sales is understated. */
  costIncomplete: boolean;
};

/**
 * A management estimate, and labelled as one wherever it is shown.
 *
 * **Why it is an estimate, precisely.** An order line snapshots the price it
 * charged but not the cost it consumed — cost lives on the catalogue's
 * effective-dated `ProductPrice`, so cost of sales here is the catalogue cost
 * that applied on the day of the sale, not what the shop actually paid for the
 * material that went into that job. It also ignores wastage, labour and any
 * line whose product had no cost recorded. It is close enough to steer by and
 * not close enough to file (PROJECT_SPEC.md §27).
 */
export function estimateProfit(
  netSales: DecimalInput,
  costOfSales: DecimalInput,
  expenses: DecimalInput,
  costIncomplete = false,
): ProfitEstimate {
  const sales = decimal(netSales);
  const cost = decimal(costOfSales);
  const spend = decimal(expenses);

  const grossProfit = sales.minus(cost);
  const estimatedProfit = grossProfit.minus(spend);

  return {
    netSales: sales,
    costOfSales: cost,
    grossProfit,
    expenses: spend,
    estimatedProfit,
    marginPercent: sales.isZero()
      ? null
      : roundMoney(estimatedProfit.dividedBy(sales).times(100)),
    costIncomplete,
  };
}
