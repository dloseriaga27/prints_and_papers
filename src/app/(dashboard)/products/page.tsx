import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowUp, Package, Plus, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  buildProductListHref,
  nextDirection,
  pageInfo,
  parseProductListParams,
  type ProductListParams,
  type ProductSortField,
} from "@/lib/catalog/list-params";
import { listCategories, listProducts } from "@/lib/catalog/queries";
import { formatPeso } from "@/lib/money";

export const metadata: Metadata = {
  title: "Products",
};

const PRODUCT_TYPE_LABELS: Record<string, string> = {
  PHYSICAL_PRODUCT: "Physical",
  PRINTING_SERVICE: "Printing",
  CUSTOM_PRODUCT: "Custom",
  SERVICE: "Service",
};

/** What one billable unit is called, so a price reads as a rate. */
const UNIT_SUFFIX: Record<string, string> = {
  FIXED: "",
  QUANTITY: " /pc",
  AREA_SQFT: " /sq.ft.",
  AREA_SQM: " /sq.m.",
  LENGTH: " /unit",
  PAGES: " /page",
  HOURS: " /hour",
  CUSTOM: " /unit",
};

const selectClass =
  "flex h-10 rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

function Filters({
  params,
  categories,
}: {
  params: ProductListParams;
  categories: { id: string; name: string }[];
}) {
  return (
    <form method="GET" action="/products" className="flex flex-wrap gap-3">
      <div className="min-w-56 flex-1 space-y-1">
        <Label htmlFor="q" className="text-xs">
          Search
        </Label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="q"
            name="q"
            defaultValue={params.search}
            placeholder="Name, SKU, description or category"
            className="pl-8"
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="category" className="text-xs">
          Category
        </Label>
        <select
          id="category"
          name="category"
          defaultValue={params.categoryId ?? ""}
          className={selectClass}
        >
          <option value="">All categories</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <Label htmlFor="type" className="text-xs">
          Type
        </Label>
        <select
          id="type"
          name="type"
          defaultValue={params.productType ?? ""}
          className={selectClass}
        >
          <option value="">All types</option>
          {Object.entries(PRODUCT_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <Label htmlFor="active" className="text-xs">
          Status
        </Label>
        <select
          id="active"
          name="active"
          defaultValue={
            params.active === null ? "all" : params.active ? "true" : "false"
          }
          className={selectClass}
        >
          <option value="true">Active only</option>
          <option value="false">Inactive only</option>
          <option value="all">Everything</option>
        </select>
      </div>

      <div className="flex items-end">
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </div>
    </form>
  );
}

function SortableHeader({
  field,
  label,
  params,
  className,
}: {
  field: ProductSortField;
  label: string;
  params: ProductListParams;
  className?: string;
}) {
  const active = params.sort === field;
  const direction = nextDirection(params, field);

  return (
    <TableHead className={className}>
      <Link
        href={buildProductListHref(params, { sort: field, direction })}
        className="inline-flex items-center gap-1 hover:text-foreground"
        aria-label={`Sort by ${label} ${direction === "asc" ? "ascending" : "descending"}`}
      >
        {label}
        {active ? (
          params.direction === "asc" ? (
            <ArrowUp className="size-3" aria-hidden="true" />
          ) : (
            <ArrowDown className="size-3" aria-hidden="true" />
          )
        ) : null}
      </Link>
    </TableHead>
  );
}

async function ProductList({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("products.view");

  const canCreate = await hasPermission("products.create");
  const params = parseProductListParams(await searchParams);
  const [{ products, total }, categories] = await Promise.all([
    listProducts(params),
    listCategories(),
  ]);
  const info = pageInfo(params, total);

  const filtered =
    params.search !== "" ||
    params.productType !== null ||
    params.categoryId !== null ||
    params.active !== true;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Products</h1>
          <p className="text-sm text-muted-foreground">
            {total === 0
              ? "No products"
              : `${info.from}-${info.to} of ${total} product${total === 1 ? "" : "s"}`}
          </p>
        </div>

        {canCreate ? (
          <Link href="/products/new" className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Add product
          </Link>
        ) : null}
      </div>

      <Card>
        <CardContent className="space-y-4">
          <Filters params={params} categories={categories} />

          {products.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <Package
                className="size-8 text-muted-foreground"
                aria-hidden="true"
              />
              <div>
                <p className="font-medium">
                  {filtered
                    ? "No products match those filters"
                    : "No products yet"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {filtered
                    ? "Try a different search, or clear the filters."
                    : "Add the first product so it can be sold and priced."}
                </p>
              </div>
              {filtered ? (
                <Link
                  href="/products"
                  className={buttonVariants({ variant: "secondary" })}
                >
                  Clear filters
                </Link>
              ) : (
                <Link href="/products/new" className={buttonVariants()}>
                  Add product
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortableHeader field="name" label="Name" params={params} />
                    <SortableHeader field="sku" label="SKU" params={params} />
                    <TableHead>Category</TableHead>
                    <SortableHeader field="type" label="Type" params={params} />
                    <SortableHeader
                      field="price"
                      label="Price"
                      params={params}
                      className="text-right"
                    />
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.map((product) => (
                    <TableRow key={product.id}>
                      <TableCell>
                        <Link
                          href={`/products/${product.id}`}
                          className="font-medium hover:underline"
                        >
                          {product.name}
                        </Link>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {product.sku}
                      </TableCell>
                      <TableCell className="text-sm">
                        {product.category?.name ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {PRODUCT_TYPE_LABELS[product.productType] ??
                          product.productType}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {product.price === null ? (
                          <span className="text-destructive">No price</span>
                        ) : (
                          <>
                            {formatPeso(product.price.price)}
                            <span className="text-xs text-muted-foreground">
                              {UNIT_SUFFIX[product.pricingType] ?? ""}
                            </span>
                          </>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={product.isActive ? "secondary" : "outline"}
                        >
                          {product.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {info.totalPages > 1 ? (
            <div className="flex items-center justify-between gap-3 border-t pt-4">
              <p className="text-sm text-muted-foreground">
                Page {info.page} of {info.totalPages}
              </p>
              <div className="flex gap-2">
                {info.hasPrevious ? (
                  <Link
                    href={buildProductListHref(params, { page: info.page - 1 })}
                    className={buttonVariants({
                      variant: "secondary",
                      size: "sm",
                    })}
                  >
                    Previous
                  </Link>
                ) : (
                  <Button variant="secondary" size="sm" disabled>
                    Previous
                  </Button>
                )}

                {info.hasNext ? (
                  <Link
                    href={buildProductListHref(params, { page: info.page + 1 })}
                    className={buttonVariants({
                      variant: "secondary",
                      size: "sm",
                    })}
                  >
                    Next
                  </Link>
                ) : (
                  <Button variant="secondary" size="sm" disabled>
                    Next
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

export default function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-96" />
        </div>
      }
    >
      <ProductList searchParams={searchParams} />
    </Suspense>
  );
}
