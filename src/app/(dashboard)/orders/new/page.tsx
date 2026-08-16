import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ChevronLeft } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth/dal";
import { listSellableProducts } from "@/lib/catalog/queries";
import { displayName } from "@/lib/customers/display";
import { listCustomers } from "@/lib/customers/queries";
import { listAssignableUsers } from "@/lib/orders/queries";

import { createOrderAction } from "../actions";
import { EMPTY_LINE, OrderForm, type OrderFormValues } from "../order-form";

export const metadata: Metadata = {
  title: "New order",
};

async function NewOrderContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("orders.create");

  // The catalogue price shown depends on "today", which is a request-time
  // answer — Cache Components rejects a clock read during a prerender.
  await connection();

  const params = await searchParams;
  const preselected = params["customer"];

  const [customers, products, staff] = await Promise.all([
    listCustomers({
      search: "",
      type: null,
      status: "ACTIVE",
      includeArchived: false,
      sort: "name",
      direction: "asc",
      page: 1,
      pageSize: 500,
    }),
    listSellableProducts(),
    listAssignableUsers(),
  ]);

  const values: OrderFormValues = {
    customerId: typeof preselected === "string" ? preselected : "",
    source: "MANUAL",
    priority: "NORMAL",
    dueDate: "",
    assignedToId: "",
    notes: "",
    items: [EMPTY_LINE],
  };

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
        <h1 className="mt-1 text-2xl font-bold tracking-tight">New order</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Order details</CardTitle>
          <CardDescription>
            Saved as a quote. Nothing is committed until it moves on from there,
            and the price is taken from the catalogue when you save — not from
            this page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OrderForm
            action={createOrderAction}
            values={values}
            customers={customers.customers.map((customer) => ({
              id: customer.id,
              label: `${displayName(customer)} (${customer.customerCode})`,
            }))}
            products={products.map((product) => ({
              id: product.id,
              sku: product.sku,
              name: product.name,
              pricingType: product.pricingType,
              dimensionUnit: product.dimensionUnit,
              priceUnit: product.priceUnit,
              price: product.price?.toFixed(2) ?? "0.00",
            }))}
            staff={staff}
            submitLabel="Create quote"
            cancelHref="/orders"
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function NewOrderPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <NewOrderContent searchParams={searchParams} />
    </Suspense>
  );
}
