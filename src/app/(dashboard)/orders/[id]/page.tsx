import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Pencil, Zap } from "lucide-react";

import { OrderStatusBadge } from "@/components/orders/status-badge";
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
import { hasPermission, requirePermission } from "@/lib/auth/dal";
import { displayName } from "@/lib/customers/display";
import { balanceOf } from "@/lib/finance/settlement";
import { formatPeso, formatUnits } from "@/lib/money";
import { ORDER_PRIORITY_LABELS, ORDER_SOURCE_LABELS } from "@/lib/orders/labels";
import { getOrder } from "@/lib/orders/queries";
import {
  isEditable,
  nextStatuses,
  ORDER_STATUS_LABELS,
  requiresReason,
} from "@/lib/orders/status";
import { formatDate } from "@/lib/tax/periods";

import { PaymentForm } from "./payment-form";
import { StatusControls, type StatusOption } from "./status-controls";

export const metadata: Metadata = {
  title: "Order",
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Cash",
  GCASH: "GCash",
  MAYA: "Maya",
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  SHOPEE: "Shopee",
  TIKTOK_SHOP: "TikTok Shop",
  OTHER: "Other",
};

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

/** The measurements actually entered, as a readable phrase. */
function measurementOf(item: {
  width: unknown;
  height: unknown;
  length: unknown;
  pages: unknown;
  hours: unknown;
  customUnits: unknown;
  dimensionUnit: string | null;
}): string | null {
  const unit = item.dimensionUnit ?? "";
  const decimal = (value: unknown): string | null =>
    value === null || value === undefined
      ? null
      : formatUnits(value as never);

  const width = decimal(item.width);
  const height = decimal(item.height);

  if (width !== null && height !== null) {
    return `${width}${unit} × ${height}${unit}`;
  }

  const single =
    decimal(item.length) ??
    decimal(item.pages) ??
    decimal(item.hours) ??
    decimal(item.customUnits);

  return single === null ? null : `${single}${unit}`;
}

async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("orders.view");

  const { id } = await params;
  const order = await getOrder(id);

  if (order === null) {
    notFound();
  }

  const [canUpdate, canCancel] = await Promise.all([
    hasPermission("orders.update"),
    hasPermission("orders.cancel"),
  ]);

  // Summed from the payments and refunds rather than read from a column, for
  // the same reason stock is summed from its ledger: a cached copy would be a
  // second source of truth for money. A refund puts what it gave back on the
  // customer's side again.
  const balance = balanceOf(order.total, order.payments, order.refunds);
  const canPay = await hasPermission("payments.create");
  const canRefund = await hasPermission("payments.refund");

  // Only the moves the status machine allows, filtered by what this user may
  // actually do. The server re-checks both.
  const options: StatusOption[] = nextStatuses(order.status)
    .filter((status) => (status === "CANCELLED" ? canCancel : canUpdate))
    // ON_HOLD is offered as its own button; resuming is a separate control.
    .map((status) => ({
      status,
      label:
        status === "ON_HOLD"
          ? "Put on hold"
          : status === "CANCELLED"
            ? "Cancel order"
            : `Move to ${ORDER_STATUS_LABELS[status].toLowerCase()}`,
      needsReason: requiresReason(status),
    }));

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/orders"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Orders
        </Link>

        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-mono text-2xl font-bold tracking-tight">
              {order.orderNumber}
            </h1>
            <p className="text-sm text-muted-foreground">
              <Link
                href={`/customers/${order.customer.id}`}
                className="hover:underline"
              >
                {displayName(order.customer)}
              </Link>
              {/*
                A counter sale sits on the shared walk-in record, so the name
                the cashier was given is the only thing that says who this was
                actually for.
              */}
              {order.salesDocument?.buyerName == null
                ? null
                : ` · ${order.salesDocument.buyerName}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {order.priority === "RUSH" ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-ink-yellow-soft px-2 py-0.5 text-xs font-semibold text-ink-yellow">
                <Zap className="size-3" aria-hidden="true" />
                Rush
              </span>
            ) : null}
            <OrderStatusBadge status={order.status} />
            {canUpdate && isEditable(order.status) ? (
              <Link
                href={`/orders/${order.id}/edit`}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                <Pencil aria-hidden="true" />
                Edit
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      {order.status === "CANCELLED" ? (
        <Card>
          <CardContent className="space-y-1">
            <p className="text-sm font-medium text-destructive">
              Cancelled
              {order.cancelledAt === null
                ? ""
                : ` on ${formatDate(order.cancelledAt)}`}
            </p>
            <p className="text-sm text-muted-foreground">
              {order.cancelledReason ?? "No reason recorded."}
            </p>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Order</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-3">
              <Field label="Raised">{formatDate(order.createdAt)}</Field>
              <Field label="Due">
                {order.dueDate === null ? "—" : formatDate(order.dueDate)}
              </Field>
              <Field label="Priority">
                {ORDER_PRIORITY_LABELS[order.priority]}
              </Field>
              <Field label="Source">{ORDER_SOURCE_LABELS[order.source]}</Field>
              <Field label="Assigned to">
                {order.assignedTo?.name ?? "Nobody yet"}
              </Field>
              <Field label="Raised by">{order.createdBy?.name ?? "—"}</Field>
              <Field label="Phone">{order.customer.phone ?? "—"}</Field>
              <Field label="Email">{order.customer.email ?? "—"}</Field>
              {order.notes === null ? null : (
                <div className="sm:col-span-3">
                  <Field label="Notes">
                    <span className="whitespace-pre-wrap">{order.notes}</span>
                  </Field>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Total</CardTitle>
            <CardDescription>
              Priced from the catalogue when the order was saved.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-3xl font-bold tabular-nums tracking-tight">
              {formatPeso(order.total)}
            </p>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatPeso(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Discount</dt>
                <dd className="tabular-nums">
                  {order.discountTotal.isZero()
                    ? "—"
                    : `-${formatPeso(order.discountTotal)}`}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Tax</dt>
                <dd className="tabular-nums">{formatPeso(order.taxTotal)}</dd>
              </div>
            </dl>
            {/*
              Paid is summed from the payments, never read from a column — the
              same call made for stock and for prices. Voided payments are
              already excluded by the query.
            */}
            <dl className="space-y-1 border-t pt-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Paid</dt>
                <dd className="tabular-nums">{formatPeso(balance.paid)}</dd>
              </div>
              {balance.refunded.isZero() ? null : (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Refunded</dt>
                  <dd className="tabular-nums text-destructive">
                    -{formatPeso(balance.refunded)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Balance</dt>
                <dd
                  className={`tabular-nums ${balance.outstanding.greaterThan(0) ? "font-semibold text-ink-yellow" : ""}`}
                >
                  {formatPeso(balance.outstanding)}
                </dd>
              </div>
            </dl>

            {order.payments.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nothing paid yet.
              </p>
            ) : (
              <ul className="space-y-1 border-t pt-2 text-xs text-muted-foreground">
                {order.payments.map((payment) => (
                  <li key={payment.id} className="flex justify-between gap-2">
                    <span>
                      {PAYMENT_METHOD_LABELS[payment.method] ?? payment.method}
                      {payment.referenceNumber === null
                        ? ""
                        : ` · ${payment.referenceNumber}`}
                    </span>
                    <span className="tabular-nums">
                      {formatPeso(payment.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {order.refunds.length === 0 ? null : (
              <ul className="space-y-1 border-t pt-2 text-xs text-destructive">
                {order.refunds.map((refund) => (
                  <li key={refund.id} className="flex justify-between gap-2">
                    <span className="font-mono">{refund.refundNumber}</span>
                    <span className="tabular-nums">
                      -{formatPeso(refund.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {order.salesDocument === null ? null : (
              <Link
                href={`/pos/receipt/${order.salesDocument.id}`}
                className="block text-xs font-medium text-primary hover:underline"
              >
                {order.salesDocument.documentNumber}
                {order.salesDocument.voidedAt === null ? "" : " (voided)"}
              </Link>
            )}
          </CardContent>
        </Card>
      </div>

      {canPay || canRefund ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Money</CardTitle>
            <CardDescription>
              A deposit now and the balance on collection are two payments
              against this order. Money given back is a separate, numbered
              refund — the payment it answers to is never altered.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PaymentForm
              orderId={order.id}
              outstanding={balance.outstanding.toFixed(2)}
              netReceived={balance.netReceived.toFixed(2)}
              canRefund={canRefund && order.salesDocument !== null}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Status</CardTitle>
          <CardDescription>
            Every change is recorded below with who made it and when.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {canUpdate || canCancel ? (
            <StatusControls
              orderId={order.id}
              options={options}
              onHold={order.status === "ON_HOLD"}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              You do not have permission to change order status.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Lines</CardTitle>
          <CardDescription>
            What was charged, as it was charged. A later catalogue price change
            does not touch these figures.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Measurements</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">Discount</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {order.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    {item.productId === null ? (
                      <span className="font-medium">{item.productName}</span>
                    ) : (
                      <Link
                        href={`/products/${item.productId}`}
                        className="font-medium hover:underline"
                      >
                        {item.productName}
                      </Link>
                    )}
                    {item.sku === null ? null : (
                      <span className="ml-2 font-mono text-xs text-muted-foreground">
                        {item.sku}
                      </span>
                    )}
                    {item.notes === null ? null : (
                      <p className="text-xs text-muted-foreground">
                        {item.notes}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-sm whitespace-nowrap">
                    {measurementOf(item) ?? "—"}
                    <span className="ml-1 text-xs text-muted-foreground">
                      {item.billableUnits.equals(1)
                        ? ""
                        : `= ${formatUnits(item.billableUnits)} ${item.billableUnitLabel}`}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatUnits(item.quantity)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {formatPeso(item.unitPrice)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {item.discountAmount.isZero()
                      ? "—"
                      : `-${formatPeso(item.discountAmount)}`}
                  </TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {formatPeso(item.total)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">History</CardTitle>
          <CardDescription>Newest first. Append-only.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Change</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>By</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {order.history.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {entry.changedAt
                      .toISOString()
                      .slice(0, 16)
                      .replace("T", " ")}
                  </TableCell>
                  <TableCell className="text-sm">
                    {entry.fromStatus === null
                      ? ORDER_STATUS_LABELS[entry.toStatus]
                      : `${ORDER_STATUS_LABELS[entry.fromStatus]} → ${ORDER_STATUS_LABELS[entry.toStatus]}`}
                  </TableCell>
                  <TableCell className="max-w-56 truncate text-sm text-muted-foreground">
                    {entry.reason ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {entry.changedBy?.name ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export default function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <OrderDetail params={params} />
    </Suspense>
  );
}
