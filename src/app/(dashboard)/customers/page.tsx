import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowUp, Plus, Search, UserPlus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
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
import {
  CUSTOMER_TYPE_LABELS,
  displayName,
  secondaryName,
} from "@/lib/customers/display";
import {
  buildListHref,
  nextDirection,
  pageInfo,
  parseCustomerListParams,
  type CustomerListParams,
  type CustomerSortField,
} from "@/lib/customers/list-params";
import { listCustomers } from "@/lib/customers/queries";

export const metadata: Metadata = {
  title: "Customers",
};

const STATUS_VARIANT = {
  ACTIVE: "secondary",
  INACTIVE: "outline",
  ARCHIVED: "outline",
} as const;

/** Search, type and status filters. A GET form, so the URL stays the state. */
function Filters({ params }: { params: CustomerListParams }) {
  return (
    <form method="GET" action="/customers" className="flex flex-wrap gap-3">
      <div className="min-w-56 flex-1 space-y-1">
        <Label htmlFor="q" className="text-xs">
          Search
        </Label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="q"
            name="q"
            defaultValue={params.search}
            placeholder="Name, company, code, email, phone or TIN"
            className="pl-8"
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="type" className="text-xs">
          Type
        </Label>
        <select
          id="type"
          name="type"
          defaultValue={params.type ?? ""}
          className="flex h-10 rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <option value="">All types</option>
          {Object.entries(CUSTOMER_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <Label htmlFor="status" className="text-xs">
          Status
        </Label>
        <select
          id="status"
          name="status"
          defaultValue={params.includeArchived ? "ALL" : (params.status ?? "")}
          className="flex h-10 rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <option value="">Active and inactive</option>
          <option value="ACTIVE">Active only</option>
          <option value="INACTIVE">Inactive only</option>
          <option value="ARCHIVED">Archived only</option>
          <option value="ALL">Everything</option>
        </select>
      </div>

      <div className="flex items-end">
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </div>
    </form>
  );
}

function SortableHeader({
  field,
  label,
  params,
}: {
  field: CustomerSortField;
  label: string;
  params: CustomerListParams;
}) {
  const active = params.sort === field;
  const direction = nextDirection(params, field);

  return (
    <TableHead>
      <Link
        href={buildListHref(params, { sort: field, direction })}
        className="inline-flex items-center gap-1 hover:text-foreground"
        aria-label={`Sort by ${label} ${direction === "asc" ? "ascending" : "descending"}`}
      >
        {label}
        {active ? (
          params.direction === "asc" ? (
            <ArrowUp className="size-3" aria-hidden="true" />
          ) : (
            <ArrowDown className="size-3" aria-hidden="true" />
          )
        ) : null}
      </Link>
    </TableHead>
  );
}

function EmptyState({ params }: { params: CustomerListParams }) {
  const filtered =
    params.search !== "" || params.type !== null || params.status !== null;

  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <UserPlus className="size-8 text-muted-foreground" aria-hidden="true" />
      <div>
        <p className="font-medium">
          {filtered ? "No customers match those filters" : "No customers yet"}
        </p>
        <p className="text-sm text-muted-foreground">
          {filtered
            ? "Try a different search, or clear the filters."
            : "Add the first customer to start recording orders against them."}
        </p>
      </div>
      {filtered ? (
        <Link href="/customers" className={buttonVariants({ variant: "secondary" })}>
          Clear filters
        </Link>
      ) : (
        <Link href="/customers/new" className={buttonVariants()}>
          Add customer
        </Link>
      )}
    </div>
  );
}

async function CustomerList({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("customers.view");

  const canCreate = await hasPermission("customers.create");
  const params = parseCustomerListParams(await searchParams);
  const { customers, total } = await listCustomers(params);
  const info = pageInfo(params, total);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Customers</h1>
          <p className="text-sm text-muted-foreground">
            {total === 0
              ? "No customers"
              : `${info.from}-${info.to} of ${total} customer${total === 1 ? "" : "s"}`}
          </p>
        </div>

        {canCreate ? (
          <Link href="/customers/new" className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Add customer
          </Link>
        ) : null}
      </div>

      <Card>
        <CardContent className="space-y-4">
          <Filters params={params} />

          {customers.length === 0 ? (
            <EmptyState params={params} />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortableHeader field="name" label="Name" params={params} />
                    <SortableHeader field="code" label="Code" params={params} />
                    <SortableHeader field="type" label="Type" params={params} />
                    <TableHead>Contact</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customers.map((customer) => {
                    const secondary = secondaryName(customer);

                    return (
                      <TableRow key={customer.id}>
                        <TableCell>
                          <Link
                            href={`/customers/${customer.id}`}
                            className="font-medium hover:underline"
                          >
                            {displayName(customer)}
                          </Link>
                          {secondary === null ? null : (
                            <span className="block text-xs text-muted-foreground">
                              {secondary}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {customer.customerCode}
                        </TableCell>
                        <TableCell>
                          {CUSTOMER_TYPE_LABELS[customer.type]}
                        </TableCell>
                        <TableCell className="text-sm">
                          {customer.phone ?? customer.email ?? (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">
                          {customer.city ?? (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={STATUS_VARIANT[customer.status]}>
                            {customer.status}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {info.totalPages > 1 ? (
            <div className="flex items-center justify-between gap-3 border-t pt-4">
              <p className="text-sm text-muted-foreground">
                Page {info.page} of {info.totalPages}
              </p>
              <div className="flex gap-2">
                {info.hasPrevious ? (
                  <Link
                    href={buildListHref(params, { page: info.page - 1 })}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    Previous
                  </Link>
                ) : (
                  <Button variant="secondary" size="sm" disabled>
                    Previous
                  </Button>
                )}

                {info.hasNext ? (
                  <Link
                    href={buildListHref(params, { page: info.page + 1 })}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    Next
                  </Link>
                ) : (
                  <Button variant="secondary" size="sm" disabled>
                    Next
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function CustomerListFallback() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-32" />
      </div>
      <Skeleton className="h-96" />
    </div>
  );
}

export default function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<CustomerListFallback />}>
      <CustomerList searchParams={searchParams} />
    </Suspense>
  );
}
