import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search, Truck } from "lucide-react";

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
import { listSuppliers, parseSupplierParams } from "@/lib/purchasing/queries";

export const metadata: Metadata = {
  title: "Suppliers",
};

const selectClass =
  "flex h-10 rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

async function SupplierList({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("purchases.view");

  const canManage = await hasPermission("purchases.create");
  const params = parseSupplierParams(await searchParams);
  const suppliers = await listSuppliers(params);

  const filtered = params.search !== "" || params.active !== true;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Suppliers</h1>
          <p className="text-sm text-muted-foreground">
            {suppliers.length === 0
              ? "No suppliers"
              : `${suppliers.length} supplier${suppliers.length === 1 ? "" : "s"}`}
          </p>
        </div>

        {canManage ? (
          <Link href="/suppliers/new" className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Add supplier
          </Link>
        ) : null}
      </div>

      <Card>
        <CardContent className="space-y-4">
          <form method="GET" action="/suppliers" className="flex flex-wrap gap-3">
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
                  placeholder="Name, code, contact, email or phone"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="active" className="text-xs">
                Status
              </Label>
              <select
                id="active"
                name="active"
                defaultValue={
                  params.active === null
                    ? "all"
                    : params.active
                      ? "true"
                      : "false"
                }
                className={selectClass}
              >
                <option value="true">Active only</option>
                <option value="false">Inactive only</option>
                <option value="all">Everything</option>
              </select>
            </div>

            <div className="flex items-end">
              <Button type="submit" variant="secondary">
                Apply
              </Button>
            </div>
          </form>

          {suppliers.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <Truck className="size-8 text-muted-foreground" aria-hidden="true" />
              <div>
                <p className="font-medium">
                  {filtered ? "No suppliers match those filters" : "No suppliers yet"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {filtered
                    ? "Try a different search, or clear the filters."
                    : "Add the businesses the shop buys materials from."}
                </p>
              </div>
              {filtered ? (
                <Link
                  href="/suppliers"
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
                    <TableHead>Supplier</TableHead>
                    <TableHead>Code</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>City</TableHead>
                    <TableHead className="text-right">Orders</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {suppliers.map((supplier) => (
                    <TableRow key={supplier.id}>
                      <TableCell>
                        <Link
                          href={`/suppliers/${supplier.id}`}
                          className="font-medium hover:underline"
                        >
                          {supplier.companyName}
                        </Link>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {supplier.supplierCode}
                      </TableCell>
                      <TableCell className="text-sm">
                        {supplier.contactPerson ??
                          supplier.email ??
                          supplier.phone ?? (
                            <span className="text-muted-foreground">—</span>
                          )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {supplier.city ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {supplier._count.purchaseOrders}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={supplier.isActive ? "secondary" : "outline"}
                        >
                          {supplier.isActive ? "Active" : "Inactive"}
                        </Badge>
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

export default function SuppliersPage({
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
      <SupplierList searchParams={searchParams} />
    </Suspense>
  );
}
