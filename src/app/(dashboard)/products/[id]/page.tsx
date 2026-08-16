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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { hasPermission, requirePermission } from "@/lib/auth/dal";
import { getProduct } from "@/lib/catalog/queries";
import { formatPeso } from "@/lib/money";
import { formatDate } from "@/lib/tax/periods";

import { PriceChangeForm } from "./price-form";

export const metadata: Metadata = {
  title: "Product",
};

const PRODUCT_TYPE_LABELS: Record<string, string> = {
  PHYSICAL_PRODUCT: "Physical product",
  PRINTING_SERVICE: "Printing service",
  CUSTOM_PRODUCT: "Custom product",
  SERVICE: "Service",
};

const PRICING_LABELS: Record<string, string> = {
  FIXED: "Fixed price per item",
  QUANTITY: "Price per piece",
  AREA_SQFT: "Per square foot",
  AREA_SQM: "Per square metre",
  LENGTH: "Per linear unit",
  PAGES: "Per page",
  HOURS: "Per hour",
  CUSTOM: "Custom units",
};

const UNIT_LABELS: Record<string, string> = {
  FIXED: "item",
  QUANTITY: "piece",
  AREA_SQFT: "sq.ft.",
  AREA_SQM: "sq.m.",
  LENGTH: "unit",
  PAGES: "page",
  HOURS: "hour",
  CUSTOM: "unit",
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

async function ProductDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("products.view");

  const { id } = await params;
  const product = await getProduct(id);

  if (product === null) {
    notFound();
  }

  const canUpdate = await hasPermission("products.update");
  const unitLabel = UNIT_LABELS[product.pricingType] ?? "unit";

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

        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {product.name}
            </h1>
            <p className="text-sm text-muted-foreground">
              <span className="font-mono">{product.sku}</span>
              {product.category === null ? null : ` · ${product.category.name}`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="secondary">
              {PRODUCT_TYPE_LABELS[product.productType] ?? product.productType}
            </Badge>
            <Badge variant={product.isActive ? "default" : "outline"}>
              {product.isActive ? "Active" : "Inactive"}
            </Badge>
            {canUpdate ? (
              <Link
                href={`/products/${product.id}/edit`}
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
            <CardTitle className="text-base">Current price</CardTitle>
          </CardHeader>
          <CardContent>
            {product.currentPrice === null ? (
              <p className="text-sm text-destructive">
                No price is in force today. This product cannot be quoted until
                one is set.
              </p>
            ) : (
              <dl className="grid gap-4 sm:grid-cols-2">
                <Field label={`Price per ${unitLabel}`}>
                  <span className="text-lg font-semibold">
                    {formatPeso(product.currentPrice.price)}
                  </span>
                </Field>
                <Field label="Cost">
                  {product.currentPrice.cost === null ? (
                    <Unknown />
                  ) : (
                    formatPeso(product.currentPrice.cost)
                  )}
                </Field>
                <Field label="In force since">
                  {formatDate(product.currentPrice.effectiveFrom)}
                </Field>
                <Field label="Minimum charge">
                  {product.minimumCharge === null ? (
                    <Unknown />
                  ) : (
                    formatPeso(product.minimumCharge)
                  )}
                </Field>
              </dl>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">How it is priced</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Field label="Pricing">
                {PRICING_LABELS[product.pricingType] ?? product.pricingType}
              </Field>
              <Field label="Measured in">
                {product.dimensionUnit ?? <Unknown />}
              </Field>
              <Field label="Priced per">
                {product.priceUnit ?? product.dimensionUnit ?? <Unknown />}
              </Field>
              <Field label="Tax treatment">{product.taxCategory}</Field>
              <Field label="Inventory">
                {product.trackInventory ? "Tracked" : "Not tracked"}
              </Field>
              <Field label="Added by">
                {product.createdBy?.name ?? <Unknown />}
              </Field>
            </dl>
          </CardContent>
        </Card>

        {product.description === null ? null : (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Description</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm whitespace-pre-wrap">
                {product.description}
              </p>
            </CardContent>
          </Card>
        )}

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Price history</CardTitle>
            <CardDescription>
              Prices are never edited. A change closes the current price and
              opens a new one, so a quote from an earlier date still resolves the
              price that applied then.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Price</TableHead>
                    <TableHead>Cost</TableHead>
                    <TableHead>From</TableHead>
                    <TableHead>Until</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Changed by</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {product.prices.map((price) => (
                    <TableRow key={price.id}>
                      <TableCell className="font-medium">
                        {formatPeso(price.price)}
                      </TableCell>
                      <TableCell>
                        {price.cost === null ? (
                          <Unknown />
                        ) : (
                          formatPeso(price.cost)
                        )}
                      </TableCell>
                      <TableCell>{formatDate(price.effectiveFrom)}</TableCell>
                      <TableCell>
                        {price.effectiveTo === null ? (
                          <Badge>Current</Badge>
                        ) : (
                          formatDate(price.effectiveTo)
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {price.reason ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {price.changedBy?.name ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {canUpdate ? (
              <div className="border-t pt-5">
                <h3 className="mb-3 text-sm font-medium">Change the price</h3>
                <PriceChangeForm
                  productId={product.id}
                  currentPrice={product.currentPrice?.price.toFixed(2) ?? null}
                  unitLabel={unitLabel}
                />
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <ProductDetail params={params} />
    </Suspense>
  );
}
