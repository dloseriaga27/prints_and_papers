import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  FileText,
  Minus,
  Package,
  Plus,
  Receipt,
  ShoppingCart,
  Users,
} from "lucide-react";

import { ActivityLines } from "@/components/charts/activity-lines";
import { CustomerMix } from "@/components/charts/customer-mix";
import { StatTile } from "@/components/layout/stat-tile";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { hasPermission, requirePermission } from "@/lib/auth/dal";
import {
  getComplianceSnapshot,
  getDashboardSummary,
  type Trend,
} from "@/lib/dashboard/queries";
import { ORDER_STATUS_LABELS } from "@/lib/orders/status";
import { manilaCalendarDate } from "@/lib/tax/periods";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Dashboard",
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * The trend chip beside a headline figure.
 *
 * Direction is carried by an arrow as well as colour, and a first-ever month
 * says "first" rather than an infinite percentage.
 */
function TrendChip({ trend, unit }: { trend: Trend; unit: string }) {
  if (trend.current === 0 && trend.previous === 0) {
    return null;
  }

  if (trend.percent === null) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-success-soft px-1.5 py-0.5 text-[0.7rem] font-semibold text-success">
        <ArrowUpRight className="size-3" aria-hidden="true" />
        first {unit}
      </span>
    );
  }

  const tone =
    trend.direction === "up"
      ? "bg-success-soft text-success"
      : trend.direction === "down"
        ? "bg-ink-magenta-soft text-destructive"
        : "bg-muted text-muted-foreground";

  const Icon =
    trend.direction === "up"
      ? ArrowUpRight
      : trend.direction === "down"
        ? ArrowDownRight
        : Minus;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[0.7rem] font-semibold",
        tone,
      )}
    >
      <Icon className="size-3" aria-hidden="true" />
      {trend.direction === "up" ? "+" : ""}
      {trend.percent}%
    </span>
  );
}

async function DashboardContent() {
  const user = await requirePermission("dashboard.view");

  const [summary, compliance, canViewTax] = await Promise.all([
    getDashboardSummary(),
    getComplianceSnapshot(),
    hasPermission("tax.view"),
  ]);

  const today = manilaCalendarDate(new Date());
  const monthLabel = `${MONTHS[today.month - 1] ?? ""} ${today.year}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">
            Hi {user.name.split(" ")[0]},
          </p>
          <h1 className="mt-1 text-[2rem] leading-tight font-bold tracking-tight">
            Welcome to Prints and Papers
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {monthLabel}
            {compliance.quarter === null ? "" : ` · ${compliance.quarter.label}`}
            {compliance.registration === "NON_VAT_PERCENTAGE"
              ? ` · Non-VAT, ${compliance.percentageTaxRate ?? "—"}% percentage tax`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/customers/new"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Plus aria-hidden="true" />
            New customer
          </Link>
          <Link
            href="/products/new"
            className={buttonVariants({ size: "sm" })}
          >
            <Plus aria-hidden="true" />
            New product
          </Link>
        </div>
      </div>

      {compliance.invoiceNumberingBlocked ? (
        <Alert variant="destructive" role="alert">
          <AlertTriangle aria-hidden="true" />
          <AlertDescription>
            Invoice numbering is blocked: invoices come from BIR-printed
            booklets, and the Authority to Print serial range has not been
            recorded yet.{" "}
            <Link href="/settings" className="font-medium underline">
              Add it in Settings
            </Link>
            .
          </AlertDescription>
        </Alert>
      ) : null}

      {/*
        A statement of fact, not a failure — so yellow, not magenta. It stays on
        screen because an acknowledgement receipt is a supplementary document:
        it is not the BIR primary sales document, and a customer cannot claim
        input tax against it.
      */}
      {compliance.supplementaryDocumentInUse ? (
        <Alert role="status" className="border-warning/40 bg-warning-soft">
          <FileText aria-hidden="true" />
          <AlertDescription>
            Customers are issued an{" "}
            <span className="font-medium">Acknowledgement Receipt</span>, which
            is a supplementary document — not a BIR sales invoice, and not valid
            for a buyer&rsquo;s claim of input tax.{" "}
            <Link href="/settings" className="font-medium underline">
              Switch to sales invoices
            </Link>{" "}
            once the business is registered to issue them.
          </AlertDescription>
        </Alert>
      ) : null}

      {/*
        Two columns, as in the reference: the working content on the left and a
        narrower rail on the right. The rail is ordered first on small screens
        so the deadline is not buried under every chart on a phone.
      */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/*
          A container, not a viewport breakpoint: this column is narrower than
          the page, so how many stat cards fit depends on the column's width.
          Sizing off the viewport puts four cards in a space that holds two.
        */}
        <div className="@container order-2 space-y-4 xl:order-1">
      <div className="grid gap-4 @lg:grid-cols-2 @3xl:grid-cols-4">
        <StatTile
          label="Customers"
          value={String(summary.customers.total)}
          hint={`${summary.customers.addedThisMonth} added this month`}
          icon={Users}
          variant="accent"
          href="/customers"
          trend={<TrendChip trend={summary.customerTrend} unit="month" />}
        />
        <StatTile
          label="Products"
          value={String(summary.products.active)}
          hint={
            summary.products.withoutPrice === 0
              ? `${summary.products.total} in the catalogue`
              : `${summary.products.withoutPrice} without a price`
          }
          icon={Package}
          tone={summary.products.withoutPrice === 0 ? "cyan" : "yellow"}
          href="/products"
          trend={<TrendChip trend={summary.productTrend} unit="month" />}
        />
        {/*
          Stock is the figure the shop acts on today — a category count is not.
          The tile turns yellow only when something is actually at its reorder
          level, so the colour still means something when it appears.
        */}
        <StatTile
          label="Materials"
          value={String(summary.materials.active)}
          hint={
            summary.materials.lowStock === 0
              ? `${summary.categories.total} catalogue groupings`
              : `${summary.materials.lowStock} at or below reorder level`
          }
          icon={Boxes}
          tone={summary.materials.lowStock === 0 ? "key" : "yellow"}
          href={
            summary.materials.lowStock === 0 ? "/inventory" : "/inventory?low=1"
          }
        />
        {/*
          Not the filing countdown: that already has the sidebar's accent card
          to itself, and a number repeated three times on one screen stops being
          read at all. This is the other figure the shop is judged on.
        */}
        <StatTile
          label="Tax rate"
          value={`${compliance.percentageTaxRate ?? "—"}%`}
          hint="On gross sales, filed quarterly"
          icon={Receipt}
          variant="accent"
          {...(canViewTax ? { href: "/settings" } : {})}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Records added</CardTitle>
          <CardDescription>
            Customers and products created over the last six months.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ActivityLines data={summary.activity} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Orders</CardTitle>
          <CardDescription>
            Where the shop&rsquo;s work currently stands.
          </CardDescription>
          <CardAction>
            <Link
              href="/orders/board"
              className="text-xs font-medium text-primary hover:underline"
            >
              Production board
            </Link>
          </CardAction>
        </CardHeader>
        <CardContent>
          {summary.orders.total === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-9 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-muted">
                <ShoppingCart
                  className="size-6 text-muted-foreground"
                  aria-hidden="true"
                />
              </span>
              <div>
                <p className="text-sm font-medium">No orders yet</p>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                  Raise one to quote a job and follow it through the shop.
                </p>
              </div>
              <Link href="/orders/new" className={buttonVariants({ size: "sm" })}>
                <Plus aria-hidden="true" />
                New order
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-2xl font-bold tabular-nums">
                    {summary.orders.open}
                  </p>
                  <p className="text-xs text-muted-foreground">Still open</p>
                </div>
                <div>
                  <p className="text-2xl font-bold tabular-nums">
                    {summary.orders.inProduction}
                  </p>
                  <p className="text-xs text-muted-foreground">In production</p>
                </div>
                <div>
                  <p className="text-2xl font-bold tabular-nums">
                    {summary.orders.total}
                  </p>
                  <p className="text-xs text-muted-foreground">All time</p>
                </div>
              </div>

              <ul className="flex flex-wrap gap-2">
                {summary.orders.byStatus.map((row) => (
                  <li key={row.status}>
                    <Link
                      href={`/orders?status=${row.status}`}
                      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs hover:border-primary/40"
                    >
                      {ORDER_STATUS_LABELS[row.status]}
                      <span className="font-semibold tabular-nums">
                        {row.count}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>

              {/*
                Revenue is absent on purpose. It depends on invoices and
                payments, which do not exist yet, and an order total is not
                money received.
              */}
              <p className="text-xs text-muted-foreground">
                Revenue and outstanding balances arrive with the invoices and
                payments modules — an order total is not money received.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <RecentList
          title="Latest customers"
          href="/customers"
          empty="No customers yet."
          items={summary.recentCustomers.map((customer) => ({
            id: customer.id,
            href: `/customers/${customer.id}`,
            name: customer.name,
            code: customer.customerCode,
          }))}
        />
        <RecentList
          title="Latest products"
          href="/products"
          empty="No products yet."
          items={summary.recentProducts.map((product) => ({
            id: product.id,
            href: `/products/${product.id}`,
            name: product.name,
            code: product.sku,
          }))}
        />
      </div>
        </div>

        {/* Right rail. */}
        <div className="order-1 space-y-4 xl:order-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Customer mix</CardTitle>
              <CardDescription>By type, excluding archived.</CardDescription>
            </CardHeader>
            <CardContent>
              <CustomerMix data={summary.customersByType} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Purchasing</CardTitle>
              <CardDescription>
                Orders still expecting stock.
              </CardDescription>
              <CardAction>
                <Link
                  href="/purchasing"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  View all
                </Link>
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold tabular-nums tracking-tight">
                  {summary.purchasing.openOrders}
                </span>
                <span className="text-sm text-muted-foreground">
                  open order
                  {summary.purchasing.openOrders === 1 ? "" : "s"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {summary.purchasing.suppliers} active supplier
                {summary.purchasing.suppliers === 1 ? "" : "s"}.
              </p>
              {summary.purchasing.openOrders === 0 ? null : (
                <Link
                  href="/purchasing?open=1"
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  Receive stock
                </Link>
              )}
            </CardContent>
          </Card>

          <Card>
          <CardHeader>
            <CardTitle className="text-base">Top categories</CardTitle>
            <CardDescription>Active products per grouping.</CardDescription>
            {/* CardAction places itself in the header grid's second column —
                the header is a grid, so forcing flex here would break it. */}
            <CardAction>
              <Link
                href="/products"
                className="text-xs font-medium text-primary hover:underline"
              >
                View all
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            {summary.productsByCategory.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No active products yet.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {summary.productsByCategory.slice(0, 6).map((row, index) => {
                  const top = summary.productsByCategory[0]?.count ?? 1;
                  const share = Math.round((row.count / top) * 100);

                  return (
                    <li key={row.category} className="flex items-center gap-3">
                      <span
                        className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-semibold tabular-nums text-muted-foreground"
                        aria-hidden="true"
                      >
                        {index + 1}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {row.category}
                        </p>
                        {/* A bar per row, so the ranking is visible and not
                            only implied by the order. */}
                        <span
                          className="mt-1.5 block h-1.5 rounded-full bg-muted"
                          aria-hidden="true"
                        >
                          <span
                            className="block h-full rounded-full bg-primary"
                            style={{ width: `${share}%` }}
                          />
                        </span>
                      </div>

                      <span className="text-sm font-semibold tabular-nums">
                        {row.count}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function RecentList({
  title,
  href,
  empty,
  items,
}: {
  title: string;
  href: string;
  empty: string;
  items: { id: string; href: string; name: string; code: string }[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardAction>
          <Link
            href={href}
            className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            View all
            <ArrowRight className="size-3" aria-hidden="true" />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {empty}
          </p>
        ) : (
          <ul className="flex flex-col">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center gap-3 border-b py-2.5 last:border-0 last:pb-0 first:pt-0"
              >
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-ink-cyan-soft text-xs font-semibold text-ink-cyan"
                  aria-hidden="true"
                >
                  {item.name.slice(0, 2).toUpperCase()}
                </span>
                <Link
                  href={item.href}
                  className="min-w-0 flex-1 truncate text-sm font-medium hover:underline"
                >
                  {item.name}
                </Link>
                <Badge variant="outline" className="font-mono text-[0.65rem]">
                  {item.code}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function DashboardFallback() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-48" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-40" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-80 lg:col-span-2" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardFallback />}>
      <DashboardContent />
    </Suspense>
  );
}
