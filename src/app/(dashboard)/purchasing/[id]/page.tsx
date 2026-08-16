import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Pencil } from "lucide-react";

import { PurchaseOrderStatusBadge } from "@/components/purchasing/status-badge";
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
import { unitLabel } from "@/lib/inventory/labels";
import { formatPeso, formatUnits } from "@/lib/money";
import {
  isCancellable,
  isEditable,
  isReceivable,
  outstandingOf,
} from "@/lib/purchasing/orders";
import { getPurchaseOrder } from "@/lib/purchasing/queries";
import { formatDate } from "@/lib/tax/periods";

import { CancelOrderButton, MarkOrderedButton } from "./order-actions";
import { ReceiveForm, type ReceivableLine } from "./receive-form";

export const metadata: Metadata = {
  title: "Purchase order",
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

async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("purchases.view");

  const { id } = await params;
  const order = await getPurchaseOrder(id);

  if (order === null) {
    notFound();
  }

  const [canCreate, canReceive] = await Promise.all([
    hasPermission("purchases.create"),
    hasPermission("purchases.receive"),
  ]);

  const hasReceipts = order.items.some((item) =>
    item.receivedQuantity.greaterThan(0),
  );

  const outstandingLines: ReceivableLine[] = order.items
    .map((item) => ({ item, outstanding: outstandingOf(item) }))
    .filter((entry) => entry.outstanding.greaterThan(0))
    .map(({ item, outstanding }) => ({
      itemId: item.id,
      materialName: item.material.name,
      sku: item.material.sku,
      unitLabel: unitLabel(item.material.unit),
      ordered: formatUnits(item.quantity),
      received: formatUnits(item.receivedQuantity),
      outstanding: formatUnits(outstanding),
    }));

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/purchasing"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Purchase orders
        </Link>

        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-mono text-2xl font-bold tracking-tight">
              {order.poNumber}
            </h1>
            <p className="text-sm text-muted-foreground">
              <Link
                href={`/suppliers/${order.supplier.id}`}
                className="hover:underline"
              >
                {order.supplier.companyName}
              </Link>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PurchaseOrderStatusBadge status={order.status} />
            {canCreate && isEditable(order.status) ? (
              <>
                <Link
                  href={`/purchasing/${order.id}/edit`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  <Pencil aria-hidden="true" />
                  Edit
                </Link>
                <MarkOrderedButton orderId={order.id} />
              </>
            ) : null}
            {canCreate && isCancellable(order.status) ? (
              <CancelOrderButton orderId={order.id} hasReceipts={hasReceipts} />
            ) : null}
          </div>
        </div>
      </div>

      {order.status === "CANCELLED" ? (
        <Card>
          <CardContent className="space-y-1">
            <p className="text-sm font-medium text-destructive">
              Cancelled{order.cancelledAt === null ? "" : ` on ${formatDate(order.cancelledAt)}`}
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
              <Field label="Order date">{formatDate(order.orderDate)}</Field>
              <Field label="Expected">
                {order.expectedDate === null
                  ? "—"
                  : formatDate(order.expectedDate)}
              </Field>
              <Field label="Raised by">{order.createdBy?.name ?? "—"}</Field>
              <Field label="Contact">
                {order.supplier.contactPerson ?? "—"}
              </Field>
              <Field label="Phone">{order.supplier.phone ?? "—"}</Field>
              <Field label="Email">{order.supplier.email ?? "—"}</Field>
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
              Computed from the lines when this order was saved.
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
                <dt className="text-muted-foreground">Input tax</dt>
                <dd className="tabular-nums">{formatPeso(order.taxTotal)}</dd>
              </div>
            </dl>
            {/*
              Not an oversight that input tax is zero: the shop is non-VAT, so
              VAT charged by a supplier is not creditable and is simply part of
              what the material cost.
            */}
            <p className="text-xs text-muted-foreground">
              A non-VAT buyer cannot claim input VAT, so any VAT a supplier
              charges is part of the unit cost rather than a separate line.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Lines</CardTitle>
          <CardDescription>
            {hasReceipts
              ? "Received quantities come from the stock ledger, one movement per receipt."
              : "Nothing has been received against this order yet."}
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Material</TableHead>
                <TableHead className="text-right">Ordered</TableHead>
                <TableHead className="text-right">Received</TableHead>
                <TableHead className="text-right">Outstanding</TableHead>
                <TableHead className="text-right">Unit cost</TableHead>
                <TableHead className="text-right">Line total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {order.items.map((item) => {
                const outstanding = outstandingOf(item);

                return (
                  <TableRow key={item.id}>
                    <TableCell>
                      <Link
                        href={`/inventory/${item.material.id}`}
                        className="font-medium hover:underline"
                      >
                        {item.material.name}
                      </Link>
                      <span className="ml-2 font-mono text-xs text-muted-foreground">
                        {item.material.sku}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums whitespace-nowrap">
                      {formatUnits(item.quantity)}{" "}
                      <span className="text-xs text-muted-foreground">
                        {unitLabel(item.material.unit)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatUnits(item.receivedQuantity)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <span
                        className={
                          outstanding.isZero() ? "text-success" : undefined
                        }
                      >
                        {formatUnits(outstanding)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums whitespace-nowrap">
                      {formatPeso(item.unitCost)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums whitespace-nowrap">
                      {formatPeso(item.lineTotal)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/*
        Kept on screen once everything has arrived, so the confirmation of the
        final receipt does not disappear along with the inputs it filled.
      */}
      {isReceivable(order.status) || order.status === "RECEIVED" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Receive stock</CardTitle>
            <CardDescription>
              This is the only thing on this page that changes stock. Each line
              becomes a purchase movement on the material&rsquo;s ledger.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canReceive ? (
              <ReceiveForm orderId={order.id} lines={outstandingLines} />
            ) : (
              <p className="text-sm text-muted-foreground">
                You do not have permission to receive stock.
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

export default function PurchaseOrderPage({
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
