import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth/dal";
import { getSupplier } from "@/lib/purchasing/queries";

import { updateSupplierAction } from "../../actions";
import { SupplierForm, type SupplierFormValues } from "../../supplier-form";

export const metadata: Metadata = {
  title: "Edit supplier",
};

async function EditSupplierContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("purchases.create");

  const { id } = await params;
  const supplier = await getSupplier(id);

  if (supplier === null) {
    notFound();
  }

  const values: SupplierFormValues = {
    companyName: supplier.companyName,
    contactPerson: supplier.contactPerson ?? "",
    email: supplier.email ?? "",
    phone: supplier.phone ?? "",
    addressLine1: supplier.addressLine1 ?? "",
    addressLine2: supplier.addressLine2 ?? "",
    barangay: supplier.barangay ?? "",
    city: supplier.city ?? "",
    province: supplier.province ?? "",
    postalCode: supplier.postalCode ?? "",
    tin:
      supplier.tin === null
        ? ""
        : `${supplier.tin}${supplier.branchCode === null ? "" : `-${supplier.branchCode}`}`,
    notes: supplier.notes ?? "",
    isActive: supplier.isActive,
  };

  // Bound on the server, so the form cannot be re-pointed at another supplier.
  const action = updateSupplierAction.bind(null, supplier.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/suppliers/${supplier.id}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {supplier.companyName}
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Edit supplier</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <span className="font-mono text-sm">{supplier.supplierCode}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <SupplierForm
            action={action}
            values={values}
            submitLabel="Save changes"
            cancelHref={`/suppliers/${supplier.id}`}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function EditSupplierPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <EditSupplierContent params={params} />
    </Suspense>
  );
}
