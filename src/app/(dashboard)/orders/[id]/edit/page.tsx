import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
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
import { formatUnits } from "@/lib/money";
import { getOrder, listAssignableUsers } from "@/lib/orders/queries";
import { isEditable } from "@/lib/orders/status";
import { formatDate } from "@/lib/tax/periods";

import { updateOrderAction } from "../../actions";
import { OrderForm, type OrderFormValues } from "../../order-form";

export const metadata: Metadata = {
  title: "Edit order",
};

/** A stored Decimal back to the string the form input holds. */
function units(value: unknown): string {
  return value === null || value === undefined ? "" : formatUnits(value as never);
}

async function EditOrderContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("orders.update");
  await connection();

  const { id } = await params;
  const order = await getOrder(id);

  if (order === null) {
    notFound();
  }

  // Only a quote or an unpaid order can be edited. Enforced in the service too
  // — this just avoids showing a form whose submit is guaranteed to fail.
  if (!isEditable(order.status)) {
    redirect(`/orders/${order.id}`);
  }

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
    customerId: order.customerId,
    source: order.source,
    priority: order.priority,
    dueDate: order.dueDate === null ? "" : formatDate(order.dueDate),
    assignedToId: order.assignedToId ?? "",
    notes: order.notes ?? "",
    items: order.items.map((item) => ({
      productId: item.productId ?? "",
      quantity: units(item.quantity),
      width: units(item.width),
      height: units(item.height),
      length: units(item.length),
      pages: units(item.pages),
      hours: units(item.hours),
      customUnits: units(item.customUnits),
      discountType: item.discountType ?? "",
      discountValue: units(item.discountValue),
      notes: item.notes ?? "",
    })),
  };

  // Bound on the server, so the form cannot be re-pointed at another order.
  const action = updateOrderAction.bind(null, order.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/orders/${order.id}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {order.orderNumber}
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Edit order</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <span className="font-mono text-sm">{order.orderNumber}</span>
          </CardTitle>
          <CardDescription>
            Saving re-prices every line from the catalogue as it stands today —
            an edit is a fresh statement of what is being bought, and it is
            costed the same way a new order is.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OrderForm
            action={action}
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
            submitLabel="Save changes"
            cancelHref={`/orders/${order.id}`}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function EditOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <EditOrderContent params={params} />
    </Suspense>
  );
}
