import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ChevronLeft, ChevronRight, Info } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requirePermission } from "@/lib/auth/dal";
import { TAX_CATEGORY_LABELS } from "@/lib/catalog/labels";
import { categoryLabel, methodLabel } from "@/lib/finance/labels";
import { formatPeso } from "@/lib/money";
import { ORDER_SOURCE_LABELS } from "@/lib/orders/labels";
import { getReport } from "@/lib/reports/queries";
import {
  parseRangeParams,
  REPORT_PERIOD_LABELS,
  REPORT_PERIODS,
  shiftRange,
} from "@/lib/reports/range";
import { getCurrentTaxConfiguration } from "@/lib/tax/config";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Reports",
};

function Figure({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "positive" | "negative";
}) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          "text-2xl font-bold tabular-nums tracking-tight",
          tone === "positive" && "text-success",
          tone === "negative" && "text-destructive",
        )}
      >
        {value}
      </p>
      {hint === undefined ? null : (
        <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

/** A grouped breakdown, shown as a bar per row so the ranking is visible. */
function Breakdown({
  rows,
  label,
  empty,
}: {
  rows: { key: string; amount: { toFixed: (places: number) => string }; count: number }[];
  label: (key: string) => string;
  empty: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>
    );
  }

  const top = Number.parseFloat(rows[0]?.amount.toFixed(2) ?? "0");

  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => {
        const amount = Number.parseFloat(row.amount.toFixed(2));
        const share = top === 0 ? 0 : Math.round((amount / top) * 100);

        return (
          <li key={row.key} className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate text-sm font-medium">{label(row.key)}</p>
                <p className="text-sm font-semibold tabular-nums whitespace-nowrap">
                  ₱{row.amount.toFixed(2)}
                </p>
              </div>
              <span
                className="mt-1.5 block h-1.5 rounded-full bg-muted"
                aria-hidden="true"
              >
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${Math.max(share, 2)}%` }}
                />
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

async function Reports({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("reports.view");

  // "Which period is it" is a request-time answer.
  await connection();

  const configuration = await getCurrentTaxConfiguration();
  const range = parseRangeParams(
    await searchParams,
    new Date(),
    configuration?.fiscalYearStartMonth ?? 1,
  );
  const report = await getReport(range);

  const previous = shiftRange(range, -1, configuration?.fiscalYearStartMonth ?? 1);
  const next = shiftRange(range, 1, configuration?.fiscalYearStartMonth ?? 1);
  const href = (target: typeof range): string =>
    `/reports?period=${target.period}&on=${target.startDate}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports</h1>
          <p className="text-sm text-muted-foreground">
            {range.label}
            <span aria-hidden="true"> · </span>
            {range.startDate} to {range.endDate}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-field border p-0.5">
            {REPORT_PERIODS.map((period) => (
              <Link
                key={period}
                href={`/reports?period=${period}&on=${range.startDate}`}
                className={cn(
                  "rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors",
                  period === range.period
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {REPORT_PERIOD_LABELS[period]}
              </Link>
            ))}
          </div>

          <div className="flex gap-1">
            <Link
              href={href(previous)}
              className={buttonVariants({ variant: "outline", size: "icon-sm" })}
              aria-label={`Previous ${REPORT_PERIOD_LABELS[range.period].toLowerCase()}`}
            >
              <ChevronLeft aria-hidden="true" />
            </Link>
            <Link
              href={href(next)}
              className={buttonVariants({ variant: "outline", size: "icon-sm" })}
              aria-label={`Next ${REPORT_PERIOD_LABELS[range.period].toLowerCase()}`}
            >
              <ChevronRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>

      {/*
        The basis of each figure, stated rather than assumed. The same period
        answers differently depending on the question, and a reader who does not
        know which one they are looking at cannot use either.
      */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sales</CardTitle>
            <CardDescription>
              What was sold — documents issued in this period, voided ones
              excluded.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Figure
                label="Net sales"
                value={formatPeso(report.sales.summary.net)}
                hint={`${report.sales.summary.count} document${report.sales.summary.count === 1 ? "" : "s"}`}
              />
              <Figure
                label="Gross"
                value={formatPeso(report.sales.summary.gross)}
                hint="Before discounts"
              />
              <Figure
                label="Discounts"
                value={formatPeso(report.sales.summary.discounts)}
              />
              <Figure
                label="Tax on lines"
                value={formatPeso(report.sales.summary.tax)}
                hint={
                  configuration?.registrationType === "NON_VAT_PERCENTAGE"
                    ? "Nil — percentage tax is the seller's own"
                    : undefined
                }
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Collections</CardTitle>
            <CardDescription>
              What actually moved — payments received in this period, less
              refunds processed in it.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Figure
                label="Net received"
                value={formatPeso(report.collections.net)}
                tone={
                  report.collections.net.isNegative() ? "negative" : "default"
                }
              />
              <Figure
                label="Received"
                value={formatPeso(report.collections.received)}
              />
              <Figure
                label="Refunded"
                value={formatPeso(report.collections.refunded)}
                tone={
                  report.collections.refunded.isZero() ? "default" : "negative"
                }
              />
            </div>

            <div className="border-t pt-4">
              <Breakdown
                rows={report.collections.byMethod}
                label={methodLabel}
                empty="Nothing received in this period."
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Estimated profit</CardTitle>
          <CardDescription>
            A management estimate, not an accounting figure.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Figure
              label="Net sales"
              value={formatPeso(report.profit.netSales)}
            />
            <Figure
              label="Cost of sales"
              value={formatPeso(report.profit.costOfSales)}
              hint="Catalogue cost on the day of sale"
            />
            <Figure
              label="Expenses"
              value={formatPeso(report.profit.expenses)}
            />
            <Figure
              label="Estimated profit"
              value={formatPeso(report.profit.estimatedProfit)}
              hint={
                report.profit.marginPercent === null
                  ? undefined
                  : `${report.profit.marginPercent.toFixed(2)}% of net sales`
              }
              tone={
                report.profit.estimatedProfit.isNegative()
                  ? "negative"
                  : "positive"
              }
            />
          </div>

          {/*
            Spelled out because the spec requires management estimates to be
            distinguishable from accounting figures, and because a reader who
            takes this for a P&L will make decisions on it.
          */}
          <div className="flex items-start gap-2 rounded-field bg-muted/50 p-3 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <p>
              Cost of sales is the catalogue cost that applied on the day of each
              sale, not what the shop actually paid for the material that went
              into that job. It ignores wastage, labour and rework. Close enough
              to steer by; not a figure to file.
              {report.profit.costIncomplete
                ? " Some sold lines had no cost recorded, so this is a floor rather than an estimate."
                : ""}
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Expenses</CardTitle>
            <CardDescription>
              {report.expenses.count === 0
                ? "Nothing recorded in this period."
                : `${report.expenses.count} expense${report.expenses.count === 1 ? "" : "s"} · ${formatPeso(report.expenses.total)}`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Breakdown
              rows={report.expenses.byCategory}
              label={categoryLabel}
              empty="No expenses in this period."
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Where sales came from</CardTitle>
          </CardHeader>
          <CardContent>
            <Breakdown
              rows={report.sales.bySource}
              label={(key) =>
                (ORDER_SOURCE_LABELS as Record<string, string>)[key] ?? key
              }
              empty="No sales in this period."
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Top products</CardTitle>
          <CardDescription>
            By net amount sold, after discounts.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {report.sales.topProducts.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Nothing sold in this period.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Lines</TableHead>
                  <TableHead className="text-right">Net</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.sales.topProducts.map((row) => (
                  <TableRow key={row.key}>
                    <TableCell className="font-medium">{row.key}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.count}
                    </TableCell>
                    <TableCell className="text-right tabular-nums whitespace-nowrap">
                      {formatPeso(row.amount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {report.sales.byTaxCategory.length === 0 ? null : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sales by tax category</CardTitle>
            <CardDescription>
              The split quarterly and annual reporting needs.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Breakdown
              rows={report.sales.byTaxCategory}
              label={(key) =>
                (TAX_CATEGORY_LABELS as Record<string, string>)[key] ?? key
              }
              empty="No sales in this period."
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-96" />
        </div>
      }
    >
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}
