import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ScrollText, Search, Shield } from "lucide-react";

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
import { AUDIT_ACTIONS } from "@/lib/audit/audit";
import {
  listAuditActors,
  listAuditEntityTypes,
  listAuditEvents,
  parseAuditParams,
} from "@/lib/audit/queries";
import { requirePermission } from "@/lib/auth/dal";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Audit log",
};

const selectClass =
  "flex h-10 rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** `PURCHASE_ORDER_RECEIVED` → `Purchase order received`. */
function humanise(action: string): string {
  const words = action.toLowerCase().replaceAll("_", " ");

  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Actions that deserve to stand out when scanning a long list. */
const TONE: Record<string, string> = {
  USER_SIGN_IN_FAILED: "text-ink-yellow",
  INVOICE_VOIDED: "text-destructive",
  PAYMENT_VOIDED: "text-destructive",
  REFUND_ISSUED: "text-destructive",
  ORDER_CANCELLED: "text-destructive",
  PURCHASE_ORDER_CANCELLED: "text-destructive",
};

/** A compact rendering of a JSON payload — keys and short values only. */
function Payload({ value }: { value: unknown }) {
  if (value === null || value === undefined) {
    return <span className="text-muted-foreground">—</span>;
  }

  if (typeof value !== "object") {
    return <span>{String(value)}</span>;
  }

  const entries = Object.entries(value as Record<string, unknown>).slice(0, 4);

  return (
    <span className="text-xs text-muted-foreground">
      {entries.map(([key, entry], index) => (
        <span key={key}>
          {index === 0 ? "" : " · "}
          <span className="font-medium">{key}</span>{" "}
          {typeof entry === "object" && entry !== null
            ? "{…}"
            : String(entry).slice(0, 40)}
        </span>
      ))}
    </span>
  );
}

async function Audit({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("audit.view");

  const params = parseAuditParams(await searchParams);
  const [{ events, total, pageSize }, entityTypes, actors] = await Promise.all([
    listAuditEvents(params),
    listAuditEntityTypes(),
    listAuditActors(),
  ]);

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const query = (page: number): string => {
    const search = new URLSearchParams();

    if (params.search !== "") search.set("q", params.search);
    if (params.action !== null) search.set("action", params.action);
    if (params.entityType !== null) search.set("entity", params.entityType);
    if (params.userId !== null) search.set("user", params.userId);
    if (params.from !== null) search.set("from", params.from);
    if (params.to !== null) search.set("to", params.to);
    search.set("page", String(page));

    return `/audit?${search.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Audit log</h1>
        <p className="text-sm text-muted-foreground">
          {total === 0
            ? "No events"
            : `${total.toLocaleString("en-PH")} event${total === 1 ? "" : "s"}`}
        </p>
      </div>

      {/*
        Said once, plainly. An audit log that can be edited from the screen that
        displays it is not an audit log, and there is deliberately no write path
        behind this page.
      */}
      <Card>
        <CardContent className="flex items-start gap-3">
          <Shield
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-sm text-muted-foreground">
            Append-only. Nothing here can be edited or deleted from this screen,
            and payloads pass through redaction before they are written — no
            password, token or key reaches this table.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4">
          <form method="GET" action="/audit" className="flex flex-wrap gap-3">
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
                  placeholder="Record id, type, IP or person"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="action" className="text-xs">
                Action
              </Label>
              <select
                id="action"
                name="action"
                defaultValue={params.action ?? ""}
                className={selectClass}
              >
                <option value="">All actions</option>
                {AUDIT_ACTIONS.map((action) => (
                  <option key={action} value={action}>
                    {humanise(action)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="entity" className="text-xs">
                Record type
              </Label>
              <select
                id="entity"
                name="entity"
                defaultValue={params.entityType ?? ""}
                className={selectClass}
              >
                <option value="">All types</option>
                {entityTypes.map((entity) => (
                  <option key={entity} value={entity}>
                    {entity}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="user" className="text-xs">
                Who
              </Label>
              <select
                id="user"
                name="user"
                defaultValue={params.userId ?? ""}
                className={selectClass}
              >
                <option value="">Anyone</option>
                {actors.map((actor) => (
                  <option key={actor.id} value={actor.id}>
                    {actor.name}
                  </option>
                ))}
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

          {events.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <ScrollText
                className="size-8 text-muted-foreground"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium">No events match those filters</p>
                <p className="text-sm text-muted-foreground">
                  Try a wider date range, or clear the filters.
                </p>
              </div>
              <Link
                href="/audit"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Clear filters
              </Link>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Record</TableHead>
                      <TableHead>Who</TableHead>
                      <TableHead>Detail</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {events.map((event) => (
                      <TableRow key={event.id}>
                        <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                          {event.createdAt
                            .toISOString()
                            .slice(0, 19)
                            .replace("T", " ")}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "text-sm font-medium whitespace-nowrap",
                            TONE[event.action],
                          )}
                        >
                          {humanise(event.action)}
                        </TableCell>
                        <TableCell className="text-xs">
                          <span className="font-medium">
                            {event.entityType}
                          </span>
                          {event.entityId === null ? null : (
                            <span className="block font-mono text-muted-foreground">
                              {event.entityId.slice(0, 24)}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          {event.user === null ? (
                            <span className="text-muted-foreground">
                              System
                            </span>
                          ) : (
                            event.user.name
                          )}
                          {event.ipAddress === null ? null : (
                            <span className="block font-mono text-muted-foreground">
                              {event.ipAddress}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="max-w-80">
                          <Payload value={event.newValues ?? event.oldValues} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {pages <= 1 ? null : (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-muted-foreground">
                    Page {params.page} of {pages}
                  </p>
                  <div className="flex gap-1">
                    <Link
                      href={query(Math.max(1, params.page - 1))}
                      className={cn(
                        buttonVariants({ variant: "outline", size: "icon-sm" }),
                        params.page === 1 && "pointer-events-none opacity-50",
                      )}
                      aria-label="Previous page"
                    >
                      <ChevronLeft aria-hidden="true" />
                    </Link>
                    <Link
                      href={query(Math.min(pages, params.page + 1))}
                      className={cn(
                        buttonVariants({ variant: "outline", size: "icon-sm" }),
                        params.page === pages &&
                          "pointer-events-none opacity-50",
                      )}
                      aria-label="Next page"
                    >
                      <ChevronRight aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AuditPage({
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
      <Audit searchParams={searchParams} />
    </Suspense>
  );
}
