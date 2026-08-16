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
import { listMaterials } from "@/lib/inventory/queries";
import { listSupplierOptions } from "@/lib/purchasing/queries";
import { formatDate, manilaDate } from "@/lib/tax/periods";

import { createPurchaseOrderAction } from "../actions";
import { EMPTY_LINE, OrderForm, type OrderFormValues } from "../order-form";

export const metadata: Metadata = {
  title: "New purchase order",
};

async function NewOrderContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("purchases.create");

  // "Today" is a request-time answer. Under Cache Components, reading the clock
  // during a prerender is an error unless the read is marked dynamic first.
  await connection();

  const params = await searchParams;
  const preselected = params["supplier"];

  const [suppliers, materials] = await Promise.all([
    listSupplierOptions(),
    listMaterials({ search: "", active: true, lowOnly: false }),
  ]);

  const values: OrderFormValues = {
    supplierId: typeof preselected === "string" ? preselected : "",
    orderDate: formatDate(manilaDate(new Date())),
    expectedDate: "",
    notes: "",
    items: [EMPTY_LINE],
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/purchasing"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Purchase orders
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          New purchase order
        </h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Order details</CardTitle>
          <CardDescription>
            This is saved as a draft. Nothing reaches stock until the delivery is
            received against it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OrderForm
            action={createPurchaseOrderAction}
            values={values}
            suppliers={suppliers}
            materials={materials.map((material) => ({
              id: material.id,
              sku: material.sku,
              name: material.name,
              unit: material.unit,
              costPerUnit: material.costPerUnit.toFixed(2),
            }))}
            submitLabel="Create draft"
            cancelHref="/purchasing"
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function NewPurchaseOrderPage({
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
