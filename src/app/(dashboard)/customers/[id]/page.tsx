import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Pencil } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { hasPermission, requirePermission } from "@/lib/auth/dal";
import {
  CUSTOMER_TYPE_LABELS,
  displayName,
  formatAddress,
  secondaryName,
} from "@/lib/customers/display";
import { getCustomer } from "@/lib/customers/queries";
import { fullTin } from "@/lib/tax/tin";

import { CustomerStatusActions } from "./status-actions";

export const metadata: Metadata = {
  title: "Customer",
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

function Unknown() {
  return <span className="text-muted-foreground">—</span>;
}

async function CustomerDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("customers.view");

  // Awaited inside the Suspense boundary: with Cache Components, reading params
  // in the page shell would make the whole route block on a dynamic value.
  const { id } = await params;
  const customer = await getCustomer(id);

  if (customer === null) {
    notFound();
  }

  const canUpdate = await hasPermission("customers.update");
  const address = formatAddress(customer);
  const secondary = secondaryName(customer);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/customers"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Customers
        </Link>

        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {displayName(customer)}
            </h1>
            <p className="text-sm text-muted-foreground">
              {secondary === null ? null : `${secondary} · `}
              <span className="font-mono">{customer.customerCode}</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="secondary">
              {CUSTOMER_TYPE_LABELS[customer.type]}
            </Badge>
            <Badge variant={customer.status === "ACTIVE" ? "default" : "outline"}>
              {customer.status}
            </Badge>
            {canUpdate ? (
              <Link
                href={`/customers/${customer.id}/edit`}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                <Pencil aria-hidden="true" />
                Edit
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Contact</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Field label="Email">
                {customer.email === null ? (
                  <Unknown />
                ) : (
                  <a href={`mailto:${customer.email}`} className="hover:underline">
                    {customer.email}
                  </a>
                )}
              </Field>
              <Field label="Phone">
                {customer.phone === null ? (
                  <Unknown />
                ) : (
                  <a href={`tel:${customer.phone}`} className="hover:underline">
                    {customer.phone}
                  </a>
                )}
              </Field>
              <Field label="Contact person">
                {customer.contactPerson ?? <Unknown />}
              </Field>
              <Field label="TIN">
                {customer.tin === null ? (
                  <Unknown />
                ) : (
                  <span className="font-mono text-xs">
                    {fullTin({
                      tin: customer.tin,
                      branchCode: customer.branchCode ?? "00000",
                    })}
                  </span>
                )}
              </Field>
              <div className="space-y-0.5 sm:col-span-2">
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  Address
                </dt>
                <dd className="text-sm">
                  {address === "" ? <Unknown /> : address}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Account</CardTitle>
            <CardDescription>
              Order history, invoices, payments and outstanding balance appear
              here once those modules exist. Until then this page shows no
              figures rather than placeholder ones.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Field label="Added">
                {customer.createdAt.toISOString().slice(0, 10)}
              </Field>
              <Field label="Added by">
                {customer.createdBy?.name ?? <Unknown />}
              </Field>
            </dl>

            {canUpdate ? (
              <CustomerStatusActions
                customerId={customer.id}
                status={customer.status}
              />
            ) : null}
          </CardContent>
        </Card>

        {customer.notes === null ? null : (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Notes</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm whitespace-pre-wrap">{customer.notes}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

export default function CustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <CustomerDetail params={params} />
    </Suspense>
  );
}
