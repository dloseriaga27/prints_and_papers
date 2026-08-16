import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ChevronLeft, Receipt, Search } from "lucide-react";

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
import { requirePermission } from "@/lib/auth/dal";
import { displayName } from "@/lib/customers/display";
import { SALES_DOCUMENT_LABELS } from "@/lib/documents/sales-document";
import { formatPeso, sumMoney } from "@/lib/money";
import {
  listSalesDocuments,
  parseSalesParams,
  takingsToday,
} from "@/lib/pos/queries";

export const metadata: Metadata = {
  title: "Sales",
};

const METHOD_LABELS: Record<string, string> = {
  CASH: "Cash",
  GCASH: "GCash",
  MAYA: "Maya",
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  SHOPEE: "Shopee",
  TIKTOK_SHOP: "TikTok Shop",
  OTHER: "Other",
};

async function Sales({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("invoices.view");

  // "Today" is a request-time answer, and the takings panel depends on it.
  await connection();

  const params = parseSalesParams(await searchParams);
  const [documents, takings] = await Promise.all([
    listSalesDocuments(params),
    takingsToday(),
  ]);

  const tillTotal = sumMoney(takings.map((row) => row.amount));

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/pos"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Point of sale
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Sales</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Taken today</CardTitle>
        </CardHeader>
        <CardContent>
          {takings.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              Nothing taken yet today.
            </p>
          ) : (
            <div className="flex flex-wrap items-end gap-6">
              <div>
                <p className="text-3xl font-bold tabular-nums tracking-tight">
                  {formatPeso(tillTotal)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Across {takings.reduce((sum, row) => sum + row.count, 0)}{" "}
                  payments
                </p>
              </div>
              <ul className="flex flex-wrap gap-2">
                {takings.map((row) => (
                  <li
                    key={row.method}
                    className="rounded-full border px-2.5 py-1 text-xs"
                  >
                    {METHOD_LABELS[row.method] ?? row.method}{" "}
                    <span className="font-semibold tabular-nums">
                      {formatPeso(row.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {/*
            Voided payments are excluded — that money is not in the drawer, and
            a till figure that includes it will not reconcile at close.
          */}
          <p className="mt-3 text-xs text-muted-foreground">
            Completed payments only. Voided ones are excluded.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4">
          <form method="GET" action="/pos/sales" className="flex flex-wrap gap-3">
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
                  placeholder="Document, order or customer"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="today" className="text-xs">
                Period
              </Label>
              <select
                id="today"
                name="today"
                defaultValue={params.todayOnly ? "1" : ""}
                className="flex h-10 rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <option value="">Everything</option>
                <option value="1">Today only</option>
              </select>
            </div>

            <div className="flex items-end">
              <Button type="submit" variant="secondary">
                Apply
              </Button>
            </div>
          </form>

          {documents.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <Receipt className="size-8 text-muted-foreground" aria-hidden="true" />
              <div>
                <p className="font-medium">No sales yet</p>
                <p className="text-sm text-muted-foreground">
                  Completed sales and the documents they issued appear here.
                </p>
              </div>
              <Link href="/pos" className={buttonVariants({ size: "sm" })}>
                Open the point of sale
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Document</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Issued</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {documents.map((document) => (
                    <TableRow
                      key={document.id}
                      className={document.voidedAt === null ? "" : "opacity-60"}
                    >
                      <TableCell>
                        <Link
                          href={`/pos/receipt/${document.id}`}
                          className="font-mono text-sm font-medium hover:underline"
                        >
                          {document.documentNumber}
                        </Link>
                        {document.voidedAt === null ? null : (
                          <span className="ml-2 rounded-full bg-ink-magenta-soft px-1.5 py-0.5 text-[0.6rem] font-semibold uppercase text-destructive">
                            Voided
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {SALES_DOCUMENT_LABELS[document.documentType]}
                      </TableCell>
                      <TableCell className="text-sm">
                        {/*
                          The name the counter was given wins: a walk-in sale is
                          booked against the shared walk-in row, and that row is
                          not who bought anything.
                        */}
                        {document.buyerName === null ? (
                          <Link
                            href={`/customers/${document.customer.id}`}
                            className="hover:underline"
                          >
                            {displayName(document.customer)}
                          </Link>
                        ) : (
                          <>
                            {document.buyerName}
                            <span className="block text-xs text-muted-foreground">
                              Walk-in
                            </span>
                          </>
                        )}
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap">
                        {document.issuedAt.toISOString().slice(0, 16).replace("T", " ")}
                      </TableCell>
                      <TableCell className="text-right tabular-nums whitespace-nowrap">
                        {formatPeso(document.total)}
                      </TableCell>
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

export default function SalesPage({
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
      <Sales searchParams={searchParams} />
    </Suspense>
  );
}
