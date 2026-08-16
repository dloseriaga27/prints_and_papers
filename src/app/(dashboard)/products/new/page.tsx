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
import { listCategories } from "@/lib/catalog/queries";

import { createProductAction } from "../actions";
import { EMPTY_PRODUCT, ProductForm } from "../product-form";

export const metadata: Metadata = {
  title: "Add product",
};

async function NewProductContent() {
  await requirePermission("products.create");

  const categories = await listCategories();

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/products"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Products
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Add product
        </h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Product details</CardTitle>
          <CardDescription>
            The price you set here becomes the opening price, effective from
            today. Later changes are dated, so past quotes stay explicable.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProductForm
            action={createProductAction}
            values={EMPTY_PRODUCT}
            categories={categories}
            submitLabel="Add product"
            cancelHref="/products"
            includePrice
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function NewProductPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <NewProductContent />
    </Suspense>
  );
}
