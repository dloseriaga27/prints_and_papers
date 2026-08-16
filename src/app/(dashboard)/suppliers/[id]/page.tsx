import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Pencil, Plus } from "lucide-react";

import { PurchaseOrderStatusBadge } from "@/components/purchasing/status-badge";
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
import { getSupplier, supplierPurchaseTotal } from "@/lib/purchasing/queries";
import { formatDate } from "@/lib/tax/periods";

export const metadata: Metadata = {
  title: "Supplier",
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

async function SupplierDetail({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("purchases.view");

  const { id } = await params;
  const supplier = await getSupplier(id);

  if (supplier === null) {
    notFound();
  }

  const [canManage, purchased] = await Promise.all([
    hasPermission("purchases.create"),
    supplierPurchaseTotal(supplier.id),
  ]);

  const address = [
    supplier.addressLine1,
    supplier.addressLine2,
    supplier.barangay,
    supplier.city,
    supplier.province,
    supplier.postalCode,
  ].filter((part): part is string => part !== null && part !== "");

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/suppliers"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Suppliers
        </Link>

        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {supplier.companyName}
            </h1>
            <p className="text-sm text-muted-foreground">
              <span className="font-mono">{supplier.supplierCode}</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant={supplier.isActive ? "default" : "outline"}>
              {supplier.isActive ? "Active" : "Inactive"}
            </Badge>
            {canManage ? (
              <>
                <Link
                  href={`/suppliers/${supplier.id}/edit`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  <Pencil aria-hidden="true" />
                  Edit
                </Link>
                {supplier.isActive ? (
                  <Link
                    href={`/purchasing/new?supplier=${supplier.id}`}
                    className={buttonVariants({ size: "sm" })}
                  >
                    <Plus aria-hidden="true" />
                    New order
                  </Link>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Field label="Contact person">
                {supplier.contactPerson ?? "—"}
              </Field>
              <Field label="Phone">{supplier.phone ?? "—"}</Field>
              <Field label="Email">{supplier.email ?? "—"}</Field>
              <Field label="TIN">
                {supplier.tin === null
                  ? "—"
                  : `${supplier.tin}${supplier.branchCode === null ? "" : `-${supplier.branchCode}`}`}
              </Field>
              <Field label="Address">
                {address.length === 0 ? "—" : address.join(", ")}
              </Field>
              <Field label="Added by">{supplier.createdBy?.name ?? "—"}</Field>
              {supplier.notes === null ? null : (
                <div className="sm:col-span-2">
                  <Field label="Notes">
                    <span className="whitespace-pre-wrap">{supplier.notes}</span>
                  </Field>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Purchased to date</CardTitle>
            <CardDescription>
              Total of every order except cancelled ones.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-3xl font-bold tabular-nums tracking-tight">
              {formatPeso(purchased)}
            </p>
            {/*
              Deliberately not called a balance. What is still owed depends on
              supplier payments, which do not exist yet — a figure derived from
              order totals alone would read like accounts payable and be wrong
              the moment anything is paid.
            */}
            <p className="text-xs text-muted-foreground">
              Not an amount owed. Supplier payments arrive with the finance
              module.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Purchase orders</CardTitle>
          <CardDescription>Most recent first.</CardDescription>
          <CardAction>
            <Link
              href={`/purchasing?supplier=${supplier.id}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              View all
            </Link>
          </CardAction>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {supplier.purchaseOrders.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Nothing ordered from this supplier yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>PO number</TableHead>
                  <TableHead>Ordered</TableHead>
                  <TableHead>Expected</TableHead>
                  <TableHead className="text-right">Lines</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {supplier.purchaseOrders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell>
                      <Link
                        href={`/purchasing/${order.id}`}
                        className="font-mono text-sm font-medium hover:underline"
                      >
                        {order.poNumber}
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
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function SupplierPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <SupplierDetail params={params} />
    </Suspense>
  );
}
