import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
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

import { createSupplierAction } from "../actions";
import { EMPTY_SUPPLIER, SupplierForm } from "../supplier-form";

export const metadata: Metadata = {
  title: "Add supplier",
};

async function NewSupplierContent() {
  await requirePermission("purchases.create");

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
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Add supplier</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Supplier details</CardTitle>
          <CardDescription>
            Only the company name is required. The supplier code is allocated
            when this is saved.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SupplierForm
            action={createSupplierAction}
            values={EMPTY_SUPPLIER}
            submitLabel="Add supplier"
            cancelHref="/suppliers"
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function NewSupplierPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <NewSupplierContent />
    </Suspense>
  );
}
