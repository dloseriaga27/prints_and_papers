import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Plus, Search } from "lucide-react";

import { PurchaseOrderStatusBadge } from "@/components/purchasing/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { formatPeso } from "@/lib/money";
import { PURCHASE_ORDER_STATUS_LABELS } from "@/lib/purchasing/labels";
import {
  listPurchaseOrders,
  listSupplierOptions,
  parsePurchaseOrderParams,
  PURCHASE_ORDER_STATUSES,
} from "@/lib/purchasing/queries";
import { formatDate } from "@/lib/tax/periods";

export const metadata: Metadata = {
  title: "Purchase orders",
};

const selectClass =
  "flex h-10 rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

async function OrderList({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("purchases.view");

  const canCreate = await hasPermission("purchases.create");
  const params = parsePurchaseOrderParams(await searchParams);
  const [orders, suppliers] = await Promise.all([
    listPurchaseOrders(params),
    listSupplierOptions(),
  ]);

  const filtered =
    params.search !== "" ||
    params.status !== null ||
    params.supplierId !== null ||
    params.openOnly;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Purchase orders</h1>
          <p className="text-sm text-muted-foreground">
            {orders.length === 0
              ? "No purchase orders"
              : `${orders.length} order${orders.length === 1 ? "" : "s"}`}
          </p>
        </div>

        {canCreate ? (
          <Link href="/purchasing/new" className={buttonVariants()}>
            <Plus aria-hidden="true" />
            New purchase order
          </Link>
        ) : null}
      </div>

      <Card>
        <CardContent className="space-y-4">
          <form method="GET" action="/purchasing" className="flex flex-wrap gap-3">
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
                  placeholder="PO number or supplier"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="status" className="text-xs">
                Status
              </Label>
              <select
                id="status"
                name="status"
                defaultValue={params.status ?? ""}
                className={selectClass}
              >
                <option value="">All statuses</option>
                {PURCHASE_ORDER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {PURCHASE_ORDER_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="supplier" className="text-xs">
                Supplier
              </Label>
              <select
                id="supplier"
                name="supplier"
                defaultValue={params.supplierId ?? ""}
                className={selectClass}
              >
                <option value="">All suppliers</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.companyName}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end">
              <Button type="submit" variant="secondary">
                Apply
              </Button>
            </div>
          </form>

          {orders.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <ClipboardList
                className="size-8 text-muted-foreground"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium">
                  {filtered
                    ? "No purchase orders match those filters"
                    : "No purchase orders yet"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {filtered
                    ? "Try a different search, or clear the filters."
                    : "Raise one to record what has been ordered and receive it into stock."}
                </p>
              </div>
              {filtered ? (
                <Link
                  href="/purchasing"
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
                    <TableHead>PO number</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead>Ordered</TableHead>
                    <TableHead>Expected</TableHead>
                    <TableHead className="text-right">Lines</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders.map((order) => (
                    <TableRow key={order.id}>
                      <TableCell>
                        <Link
                          href={`/purchasing/${order.id}`}
                          className="font-mono text-sm font-medium hover:underline"
                        >
                          {order.poNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm">
                        <Link
                          href={`/suppliers/${order.supplier.id}`}
                          className="hover:underline"
                        >
                          {order.supplier.companyName}
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap">
                        {formatDate(order.orderDate)}
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap">
                        {order.expectedDate === null
                          ? "—"
                          : formatDate(order.expectedDate)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {order._count.items}
                      </TableCell>
                      <TableCell className="text-right tabular-nums whitespace-nowrap">
                        {formatPeso(order.total)}
                      </TableCell>
                      <TableCell>
                        <PurchaseOrderStatusBadge status={order.status} />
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

export default function PurchasingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-96" />
        </div>
      }
    >
      <OrderList searchParams={searchParams} />
    </Suspense>
  );
}
