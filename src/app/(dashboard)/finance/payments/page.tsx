import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { CreditCard, Search } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { methodLabel, PAYMENT_METHOD_LABELS } from "@/lib/finance/labels";
import {
  listPayments,
  listReceivables,
  listRefunds,
  parsePaymentParams,
} from "@/lib/finance/queries";
import { formatPeso, sumMoney } from "@/lib/money";
import { formatDate } from "@/lib/tax/periods";

export const metadata: Metadata = {
  title: "Payments",
};

const selectClass =
  "flex h-10 rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

async function Payments({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("payments.view");

  // The "today only" filter and the receivables view both read the clock.
  await connection();

  const params = parsePaymentParams(await searchParams);
  const [payments, refunds, receivables] = await Promise.all([
    listPayments(params),
    listRefunds(new Date(), params.todayOnly),
    listReceivables(),
  ]);

  const received = sumMoney(
    payments
      .filter((payment) => payment.status === "COMPLETED")
      .map((payment) => payment.amount),
  );
  const givenBack = sumMoney(refunds.map((refund) => refund.amount));
  const owed = sumMoney(receivables.map((order) => order.outstanding));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Payments</h1>
        <p className="text-sm text-muted-foreground">
          Money in, money back, and what is still owed.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Received
            </p>
            <p className="text-2xl font-bold tabular-nums">
              {formatPeso(received)}
            </p>
            <p className="text-xs text-muted-foreground">
              Completed payments in this view.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Refunded
            </p>
            <p className="text-2xl font-bold tabular-nums text-destructive">
              {formatPeso(givenBack)}
            </p>
            <p className="text-xs text-muted-foreground">
              Each one its own record.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Outstanding
            </p>
            <p className="text-2xl font-bold tabular-nums">{formatPeso(owed)}</p>
            <p className="text-xs text-muted-foreground">
              Across {receivables.length} order
              {receivables.length === 1 ? "" : "s"}.
            </p>
          </CardContent>
        </Card>
      </div>

      {receivables.length === 0 ? null : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Still owed</CardTitle>
            <CardDescription>
              {/*
                Aging is not computed: it needs a due date per invoice, which
                the sales document does not carry yet. This says what is owed,
                not how late it is (PROJECT_SPEC.md §25).
              */}
              What each order still owes. Aging by 30/60/90 days arrives with
              invoice due dates.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Raised</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {receivables.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell>
                      <Link
                        href={`/orders/${order.id}`}
                        className="font-mono text-sm font-medium hover:underline"
                      >
                        {order.orderNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="text-sm">
                      {displayName(order.customer)}
                    </TableCell>
                    <TableCell className="text-sm whitespace-nowrap">
                      {formatDate(order.createdAt)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatPeso(order.total)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatPeso(order.paid)}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums text-ink-yellow">
                      {formatPeso(order.outstanding)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="space-y-4">
          <form
            method="GET"
            action="/finance/payments"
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
                  placeholder="Reference, order, document or customer"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="method" className="text-xs">
                Method
              </Label>
              <select
                id="method"
                name="method"
                defaultValue={params.method ?? ""}
                className={selectClass}
              >
                <option value="">All methods</option>
                {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="today" className="text-xs">
                Period
              </Label>
              <select
                id="today"
                name="today"
                defaultValue={params.todayOnly ? "1" : ""}
                className={selectClass}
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

          {payments.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <CreditCard
                className="size-8 text-muted-foreground"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium">No payments match</p>
                <p className="text-sm text-muted-foreground">
                  Money taken at the counter and against orders appears here.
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
                    <TableHead>Received</TableHead>
                    <TableHead>Order</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((payment) => (
                    <TableRow
                      key={payment.id}
                      className={payment.status === "VOIDED" ? "opacity-60" : ""}
                    >
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                        {payment.receivedAt
                          .toISOString()
                          .slice(0, 16)
                          .replace("T", " ")}
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/orders/${payment.order.id}`}
                          className="font-mono text-sm hover:underline"
                        >
                          {payment.order.orderNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm">
                        {payment.salesDocument?.buyerName ??
                          displayName(payment.order.customer)}
                      </TableCell>
                      <TableCell className="text-sm">
                        {methodLabel(payment.method)}
                        {payment.referenceNumber === null ? null : (
                          <span className="block text-xs text-muted-foreground">
                            {payment.referenceNumber}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums whitespace-nowrap">
                        <span
                          className={
                            payment.status === "VOIDED" ? "line-through" : ""
                          }
                        >
                          {formatPeso(payment.amount)}
                        </span>
                        {payment.status === "VOIDED" ? (
                          <span className="block text-[0.65rem] font-semibold uppercase text-destructive">
                            Voided
                          </span>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {refunds.length === 0 ? null : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Refunds</CardTitle>
            <CardDescription>
              Money given back. Each one is its own record — the payment it
              answers to was never altered.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Number</TableHead>
                  <TableHead>Order</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {refunds.map((refund) => (
                  <TableRow key={refund.id}>
                    <TableCell className="font-mono text-xs">
                      {refund.refundNumber}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/orders/${refund.order.id}`}
                        className="font-mono text-sm hover:underline"
                      >
                        {refund.order.orderNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-56 truncate text-sm text-muted-foreground">
                      {refund.reason}
                    </TableCell>
                    <TableCell className="text-sm">
                      {methodLabel(refund.method)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums whitespace-nowrap text-destructive">
                      -{formatPeso(refund.amount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function PaymentsPage({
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
      <Payments searchParams={searchParams} />
    </Suspense>
  );
}
