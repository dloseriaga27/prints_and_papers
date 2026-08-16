import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, KanbanSquare, Plus, Search, Zap } from "lucide-react";

import { OrderStatusBadge } from "@/components/orders/status-badge";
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
import { displayName } from "@/lib/customers/display";
import { formatPeso } from "@/lib/money";
import { ORDER_SOURCE_LABELS } from "@/lib/orders/labels";
import { listOrders, parseOrderParams } from "@/lib/orders/queries";
import { ORDER_STATUS_LABELS } from "@/lib/orders/status";
import { formatDate } from "@/lib/tax/periods";
import { ORDER_STATUSES } from "@/validations/order";

export const metadata: Metadata = {
  title: "Orders",
};

const selectClass =
  "flex h-10 rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

async function OrderList({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("orders.view");

  const canCreate = await hasPermission("orders.create");
  const params = parseOrderParams(await searchParams);
  const orders = await listOrders(params);

  const filtered =
    params.search !== "" ||
    params.status !== null ||
    params.source !== null ||
    params.customerId !== null ||
    params.openOnly;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Orders</h1>
          <p className="text-sm text-muted-foreground">
            {orders.length === 0
              ? "No orders"
              : `${orders.length} order${orders.length === 1 ? "" : "s"}`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/orders/board"
            className={buttonVariants({ variant: "outline" })}
          >
            <KanbanSquare aria-hidden="true" />
            Production board
          </Link>
          {canCreate ? (
            <Link href="/orders/new" className={buttonVariants()}>
              <Plus aria-hidden="true" />
              New order
            </Link>
          ) : null}
        </div>
      </div>

      <Card>
        <CardContent className="space-y-4">
          <form method="GET" action="/orders" className="flex flex-wrap gap-3">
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
                  placeholder="Order number or customer"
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
                {ORDER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {ORDER_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="source" className="text-xs">
                Source
              </Label>
              <select
                id="source"
                name="source"
                defaultValue={params.source ?? ""}
                className={selectClass}
              >
                <option value="">All sources</option>
                {Object.entries(ORDER_SOURCE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="open" className="text-xs">
                Show
              </Label>
              <select
                id="open"
                name="open"
                defaultValue={params.openOnly ? "1" : ""}
                className={selectClass}
              >
                <option value="">Everything</option>
                <option value="1">Still open</option>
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
                  {filtered ? "No orders match those filters" : "No orders yet"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {filtered
                    ? "Try a different search, or clear the filters."
                    : "Raise one to quote a job and follow it through the shop."}
                </p>
              </div>
              {filtered ? (
                <Link
                  href="/orders"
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
                    <TableHead>Order</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Due</TableHead>
                    <TableHead>Assigned</TableHead>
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
                          href={`/orders/${order.id}`}
                          className="font-mono text-sm font-medium hover:underline"
                        >
                          {order.orderNumber}
                        </Link>
                        {order.priority === "RUSH" ? (
                          <span
                            className="ml-2 inline-flex items-center gap-0.5 rounded-full bg-ink-yellow-soft px-1.5 py-0.5 text-[0.65rem] font-semibold text-ink-yellow"
                            title="Rush job"
                          >
                            <Zap className="size-2.5" aria-hidden="true" />
                            Rush
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-sm">
                        <Link
                          href={`/customers/${order.customer.id}`}
                          className="hover:underline"
                        >
                          {displayName(order.customer)}
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap">
                        {order.dueDate === null ? "—" : formatDate(order.dueDate)}
                      </TableCell>
                      <TableCell className="text-sm">
                        {order.assignedTo?.name ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {order._count.items}
                      </TableCell>
                      <TableCell className="text-right tabular-nums whitespace-nowrap">
                        {formatPeso(order.total)}
                      </TableCell>
                      <TableCell>
                        <OrderStatusBadge status={order.status} />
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

export default function OrdersPage({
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
      <OrderList searchParams={searchParams} />
    </Suspense>
  );
}
