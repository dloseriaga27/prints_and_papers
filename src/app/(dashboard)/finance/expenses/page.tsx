import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, Plus, Search, Wallet } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { hasPermission, requirePermission } from "@/lib/auth/dal";
import {
  categoryLabel,
  EXPENSE_CATEGORY_LABELS,
  methodLabel,
} from "@/lib/finance/labels";
import {
  expenseTotals,
  listExpenses,
  parseExpenseParams,
} from "@/lib/finance/queries";
import { formatPeso } from "@/lib/money";
import { formatDate } from "@/lib/tax/periods";

export const metadata: Metadata = {
  title: "Expenses",
};

const selectClass =
  "flex h-10 rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

async function Expenses({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("expenses.view");

  const canCreate = await hasPermission("expenses.create");
  const canEdit = await hasPermission("expenses.update");
  const params = parseExpenseParams(await searchParams);
  const [expenses, totals] = await Promise.all([
    listExpenses(params),
    expenseTotals(params),
  ]);

  const filtered =
    params.search !== "" ||
    params.category !== null ||
    params.from !== null ||
    params.to !== null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Expenses</h1>
          <p className="text-sm text-muted-foreground">
            {totals.count === 0
              ? "Nothing recorded"
              : `${totals.count} expense${totals.count === 1 ? "" : "s"} · ${formatPeso(totals.total)}`}
          </p>
        </div>

        {canCreate ? (
          <Link href="/finance/expenses/new" className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Record expense
          </Link>
        ) : null}
      </div>

      {totals.byCategory.length === 0 ? null : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">By category</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-wrap gap-2">
              {totals.byCategory.map((row) => (
                <li key={row.category}>
                  <Link
                    href={`/finance/expenses?category=${row.category}`}
                    className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs hover:border-primary/40"
                  >
                    {categoryLabel(row.category)}
                    <span className="font-semibold tabular-nums">
                      {formatPeso(row.amount)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="space-y-4">
          <form
            method="GET"
            action="/finance/expenses"
            className="flex flex-wrap gap-3"
          >
            <div className="min-w-56 flex-1 space-y-1">
              <Label htmlFor="q" className="text-xs">
                Search
              </Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="q"
                  name="q"
                  defaultValue={params.search}
                  placeholder="Number, payee or description"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="category" className="text-xs">
                Category
              </Label>
              <select
                id="category"
                name="category"
                defaultValue={params.category ?? ""}
                className={selectClass}
              >
                <option value="">All categories</option>
                {Object.entries(EXPENSE_CATEGORY_LABELS).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="from" className="text-xs">
                From
              </Label>
              <Input
                id="from"
                name="from"
                type="date"
                defaultValue={params.from ?? ""}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="to" className="text-xs">
                To
              </Label>
              <Input
                id="to"
                name="to"
                type="date"
                defaultValue={params.to ?? ""}
              />
            </div>

            <div className="flex items-end">
              <Button type="submit" variant="secondary">
                Apply
              </Button>
            </div>
          </form>

          {expenses.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <Wallet className="size-8 text-muted-foreground" aria-hidden="true" />
              <div>
                <p className="font-medium">
                  {filtered
                    ? "No expenses match those filters"
                    : "No expenses yet"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {filtered
                    ? "Try a different search, or clear the filters."
                    : "Record what the shop spends, so the reports have both sides."}
                </p>
              </div>
              {filtered ? (
                <Link
                  href="/finance/expenses"
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  Clear filters
                </Link>
              ) : null}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Number</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Paid to</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    {canEdit ? <TableHead className="w-12" /> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {expenses.map((expense) => (
                    <TableRow key={expense.id}>
                      <TableCell className="font-mono text-xs">
                        {expense.expenseNumber}
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap">
                        {formatDate(expense.expenseDate)}
                      </TableCell>
                      <TableCell className="text-sm">
                        {categoryLabel(expense.category)}
                      </TableCell>
                      <TableCell className="text-sm">
                        {expense.payee}
                        {expense.supplier === null ? null : (
                          <Link
                            href={`/suppliers/${expense.supplier.id}`}
                            className="block text-xs text-muted-foreground hover:underline"
                          >
                            {expense.supplier.companyName}
                          </Link>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {methodLabel(expense.method)}
                        {expense.referenceNumber === null ? null : (
                          <span className="block text-xs text-muted-foreground">
                            {expense.referenceNumber}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums whitespace-nowrap">
                        {formatPeso(expense.amount)}
                      </TableCell>
                      {canEdit ? (
                        <TableCell className="text-right">
                          <Link
                            href={`/finance/expenses/${expense.id}/edit`}
                            className={buttonVariants({
                              variant: "ghost",
                              size: "icon-sm",
                            })}
                            aria-label={`Edit ${expense.expenseNumber}`}
                          >
                            <Pencil aria-hidden="true" />
                          </Link>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function ExpensesPage({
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
      <Expenses searchParams={searchParams} />
    </Suspense>
  );
}
