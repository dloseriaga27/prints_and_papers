import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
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
import { formatUnits } from "@/lib/money";
import { isEditable } from "@/lib/purchasing/orders";
import { getPurchaseOrder, listSupplierOptions } from "@/lib/purchasing/queries";
import { formatDate } from "@/lib/tax/periods";

import { updatePurchaseOrderAction } from "../../actions";
import { OrderForm, type OrderFormValues } from "../../order-form";

export const metadata: Metadata = {
  title: "Edit purchase order",
};

async function EditOrderContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("purchases.create");

  const { id } = await params;
  const order = await getPurchaseOrder(id);

  if (order === null) {
    notFound();
  }

  // Only a draft can be edited. Enforced in the service too — this just avoids
  // showing a form whose submit is guaranteed to fail.
  if (!isEditable(order.status)) {
    redirect(`/purchasing/${order.id}`);
  }

  const [suppliers, materials] = await Promise.all([
    listSupplierOptions(),
    listMaterials({ search: "", active: true, lowOnly: false }),
  ]);

  const values: OrderFormValues = {
    supplierId: order.supplierId,
    orderDate: formatDate(order.orderDate),
    expectedDate:
      order.expectedDate === null ? "" : formatDate(order.expectedDate),
    notes: order.notes ?? "",
    items: order.items.map((item) => ({
      materialId: item.materialId,
      quantity: formatUnits(item.quantity),
      unitCost: item.unitCost.toFixed(2),
    })),
  };

  // Bound on the server, so the form cannot be re-pointed at another order.
  const action = updatePurchaseOrderAction.bind(null, order.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/purchasing/${order.id}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {order.poNumber}
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          Edit purchase order
        </h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <span className="font-mono text-sm">{order.poNumber}</span>
          </CardTitle>
          <CardDescription>
            Only a draft can be changed. Once it has been sent to the supplier,
            what was ordered is fixed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OrderForm
            action={action}
            values={values}
            suppliers={suppliers}
            materials={materials.map((material) => ({
              id: material.id,
              sku: material.sku,
              name: material.name,
              unit: material.unit,
              costPerUnit: material.costPerUnit.toFixed(2),
            }))}
            submitLabel="Save changes"
            cancelHref={`/purchasing/${order.id}`}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function EditPurchaseOrderPage({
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
