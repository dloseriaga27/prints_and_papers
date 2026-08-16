import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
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
import { getMaterial } from "@/lib/inventory/queries";

import { updateMaterialAction } from "../../actions";
import { MaterialForm, type MaterialFormValues } from "../../material-form";

export const metadata: Metadata = {
  title: "Edit material",
};

async function EditMaterialContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("inventory.adjust");

  const { id } = await params;
  const material = await getMaterial(id);

  if (material === null) {
    notFound();
  }

  const values: MaterialFormValues = {
    sku: material.sku,
    name: material.name,
    description: material.description ?? "",
    category: material.category ?? "",
    unit: material.unit,
    costPerUnit: material.costPerUnit.toFixed(2),
    reorderLevel: material.reorderLevel.toFixed(2),
    isActive: material.isActive,
  };

  // Bound on the server, so the form cannot be re-pointed at another material.
  const action = updateMaterialAction.bind(null, material.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/inventory/${material.id}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {material.name}
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          Edit material
        </h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <span className="font-mono text-sm">{material.sku}</span>
          </CardTitle>
          <CardDescription>
            This form never changes the quantity on hand. Stock only moves
            through the ledger, so use &ldquo;Record a movement&rdquo; on the
            material page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MaterialForm
            action={action}
            values={values}
            submitLabel="Save changes"
            cancelHref={`/inventory/${material.id}`}
            includeOpeningStock={false}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function EditMaterialPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <EditMaterialContent params={params} />
    </Suspense>
  );
}
