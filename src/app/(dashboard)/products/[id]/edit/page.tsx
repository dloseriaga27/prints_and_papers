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
import { getProduct, listCategories } from "@/lib/catalog/queries";

import { updateProductAction } from "../../actions";
import { ProductForm, type ProductFormValues } from "../../product-form";

export const metadata: Metadata = {
  title: "Edit product",
};

async function EditProductContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("products.update");

  const { id } = await params;
  const [product, categories] = await Promise.all([
    getProduct(id),
    listCategories(),
  ]);

  if (product === null) {
    notFound();
  }

  const values: ProductFormValues = {
    sku: product.sku,
    name: product.name,
    description: product.description ?? "",
    categoryId: product.categoryId ?? "",
    productType: product.productType,
    pricingType: product.pricingType,
    taxCategory: product.taxCategory,
    dimensionUnit: product.dimensionUnit ?? "",
    priceUnit: product.priceUnit ?? "",
    minimumCharge: product.minimumCharge?.toFixed(2) ?? "",
    trackInventory: product.trackInventory,
    isActive: product.isActive,
    price: "",
    cost: "",
  };

  // Bound on the server, so the form cannot be re-pointed at another product.
  const action = updateProductAction.bind(null, product.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/products/${product.id}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {product.name}
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Edit product
        </h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <span className="font-mono text-sm">{product.sku}</span>
          </CardTitle>
          <CardDescription>
            This form does not change the price. Use &ldquo;Change the
            price&rdquo; on the product page, which records the date the new
            price takes effect.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProductForm
            action={action}
            values={values}
            categories={categories}
            submitLabel="Save changes"
            cancelHref={`/products/${product.id}`}
            includePrice={false}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <EditProductContent params={params} />
    </Suspense>
  );
}
