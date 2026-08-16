import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { CalendarClock, ChevronLeft, User, Zap } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth/dal";
import { displayName } from "@/lib/customers/display";
import { formatUnits } from "@/lib/money";
import { getProductionBoard } from "@/lib/orders/queries";
import { ORDER_STATUS_LABELS } from "@/lib/orders/status";
import { formatDate, manilaDate } from "@/lib/tax/periods";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Production board",
};

/**
 * The production board (PROJECT_SPEC.md §18).
 *
 * A column per shop-floor status, read-only. Moving a job happens on its own
 * page, where the status machine can offer only the legal moves and a hold or
 * cancellation can capture its reason — a drag-and-drop board would have to
 * either skip that or interrupt with a dialog mid-drag.
 */
async function Board() {
  await requirePermission("orders.view");

  // "Overdue" is a request-time answer, so the clock read is marked dynamic.
  await connection();

  const [columns, today] = await Promise.all([
    getProductionBoard(),
    Promise.resolve(manilaDate(new Date())),
  ]);

  const total = columns.reduce((sum, column) => sum + column.orders.length, 0);
  const overdue = columns.reduce(
    (sum, column) =>
      sum +
      column.orders.filter(
        (order) => order.dueDate !== null && order.dueDate < today,
      ).length,
    0,
  );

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
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          Production board
        </h1>
        <p className="text-sm text-muted-foreground">
          <span>
            {total === 0
              ? "Nothing on the floor"
              : `${total} job${total === 1 ? "" : "s"} in the shop`}
          </span>
          <span aria-hidden="true"> · </span>
          <span>rush first, then by due date</span>
          {overdue === 0 ? null : (
            <>
              <span aria-hidden="true"> · </span>
              <span className="font-semibold text-destructive">
                {overdue} overdue
              </span>
            </>
          )}
        </p>
      </div>

      {total === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="font-medium">Nothing is in production</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Orders appear here once they reach design or printing.
            </p>
          </CardContent>
        </Card>
      ) : (
        /*
          The columns are a pipeline, so they must keep reading left-to-right —
          wrapping them would break the sequence. `minmax(15rem, 1fr)` lets them
          share the width when the screen is wide enough and hold their minimum
          and scroll when it is not, so a wide monitor shows the whole floor
          without a scrollbar and a laptop still works.
        */
        <div className="overflow-x-auto pb-2">
          <div className="grid auto-cols-[minmax(15rem,1fr)] grid-flow-col gap-3">
            {columns.map((column) => (
              <section
                key={column.status}
                className="flex flex-col rounded-card border bg-card"
                aria-label={ORDER_STATUS_LABELS[column.status]}
              >
                <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
                  <h2 className="truncate text-sm font-semibold">
                    {ORDER_STATUS_LABELS[column.status]}
                  </h2>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
                      column.orders.length === 0
                        ? "bg-muted text-muted-foreground"
                        : "bg-ink-cyan-soft text-ink-cyan",
                    )}
                  >
                    {column.orders.length}
                  </span>
                </div>

                {/* `flex-1` so every column is the same height, which is what
                    makes the row read as a board rather than as six lists. */}
                <div className="flex-1 space-y-2 p-2">
                  {column.orders.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      Empty
                    </p>
                  ) : (
                    column.orders.map((order) => {
                      const late =
                        order.dueDate !== null && order.dueDate < today;

                      return (
                        <Link
                          key={order.id}
                          href={`/orders/${order.id}`}
                          className={cn(
                            "block rounded-field border bg-card p-2.5 transition-colors hover:border-primary/40 hover:bg-muted/30",
                            // A rush job is marked by an edge rather than a
                            // fill, so a column of them stays readable.
                            order.priority === "RUSH" &&
                              "border-l-2 border-l-ink-yellow",
                            late && "border-l-2 border-l-destructive",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-mono text-[0.7rem] text-muted-foreground">
                              {order.orderNumber}
                            </span>
                            {order.priority === "RUSH" ? (
                              <span
                                className="inline-flex items-center gap-0.5 rounded-full bg-ink-yellow-soft px-1.5 py-0.5 text-[0.65rem] font-semibold text-ink-yellow"
                                title="Rush job"
                              >
                                <Zap className="size-2.5" aria-hidden="true" />
                                Rush
                              </span>
                            ) : null}
                          </div>

                          <p className="truncate text-sm font-semibold">
                            {displayName(order.customer)}
                          </p>

                          <ul className="mt-1.5 space-y-0.5">
                            {order.items.map((item, index) => (
                              <li
                                key={index}
                                className="truncate text-xs text-muted-foreground"
                              >
                                {formatUnits(item.quantity)} ×{" "}
                                {item.productName}
                              </li>
                            ))}
                            {order._count.items > order.items.length ? (
                              <li className="text-xs text-muted-foreground">
                                +{order._count.items - order.items.length} more
                              </li>
                            ) : null}
                          </ul>

                          {order.dueDate === null &&
                          order.assignedTo === null ? null : (
                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-1.5 text-[0.7rem]">
                              {order.dueDate === null ? null : (
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1",
                                    late
                                      ? "font-semibold text-destructive"
                                      : "text-muted-foreground",
                                  )}
                                >
                                  <CalendarClock
                                    className="size-3"
                                    aria-hidden="true"
                                  />
                                  {formatDate(order.dueDate)}
                                  {late ? " — overdue" : ""}
                                </span>
                              )}
                              {order.assignedTo === null ? null : (
                                <span className="inline-flex min-w-0 items-center gap-1 text-muted-foreground">
                                  <User
                                    className="size-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">
                                    {order.assignedTo.name}
                                  </span>
                                </span>
                              )}
                            </div>
                          )}
                        </Link>
                      );
                    })
                  )}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function BoardPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-96" />
        </div>
      }
    >
      <Board />
    </Suspense>
  );
}
