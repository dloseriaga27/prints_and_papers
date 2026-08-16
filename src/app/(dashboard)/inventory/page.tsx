import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Boxes, Plus, Search, TriangleAlert } from "lucide-react";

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
import { unitLabel } from "@/lib/inventory/labels";
import { needsReorder } from "@/lib/inventory/movements";
import { listMaterials, parseMaterialParams } from "@/lib/inventory/queries";
import { formatPeso } from "@/lib/money";

export const metadata: Metadata = {
  title: "Materials",
};

const selectClass =
  "flex h-10 rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

async function MaterialList({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("inventory.view");

  const canManage = await hasPermission("inventory.adjust");
  const params = parseMaterialParams(await searchParams);
  const materials = await listMaterials(params);

  const low = materials.filter((material) =>
    needsReorder(material.stock, material.reorderLevel),
  ).length;

  const filtered =
    params.search !== "" || params.active !== true || params.lowOnly;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Materials</h1>
          <p className="text-sm text-muted-foreground">
            {materials.length === 0
              ? "No materials"
              : `${materials.length} material${materials.length === 1 ? "" : "s"}`}
            {low === 0 ? "" : ` · ${low} at or below reorder level`}
          </p>
        </div>

        {canManage ? (
          <Link href="/inventory/new" className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Add material
          </Link>
        ) : null}
      </div>

      {low > 0 && !params.lowOnly ? (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3">
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-field bg-ink-yellow-soft text-ink-yellow"
              aria-hidden="true"
            >
              <TriangleAlert className="size-4" />
            </span>
            <p className="text-sm">
              <span className="font-semibold">{low}</span> material
              {low === 1 ? " is" : "s are"} at or below the reorder level.
            </p>
            <Link
              href="/inventory?low=1"
              className={cnButton()}
            >
              Show them
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="space-y-4">
          <form method="GET" action="/inventory" className="flex flex-wrap gap-3">
            <div className="min-w-56 flex-1 space-y-1">
              <Label htmlFor="q" className="text-xs">
                Search
              </Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="q"
                  name="q"
                  defaultValue={params.search}
                  placeholder="Name, SKU or category"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="active" className="text-xs">
                Status
              </Label>
              <select
                id="active"
                name="active"
                defaultValue={
                  params.active === null
                    ? "all"
                    : params.active
                      ? "true"
                      : "false"
                }
                className={selectClass}
              >
                <option value="true">Active only</option>
                <option value="false">Inactive only</option>
                <option value="all">Everything</option>
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="low" className="text-xs">
                Stock
              </Label>
              <select
                id="low"
                name="low"
                defaultValue={params.lowOnly ? "1" : ""}
                className={selectClass}
              >
                <option value="">All levels</option>
                <option value="1">At or below reorder</option>
              </select>
            </div>

            <div className="flex items-end">
              <Button type="submit" variant="secondary">
                Apply
              </Button>
            </div>
          </form>

          {materials.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <Boxes className="size-8 text-muted-foreground" aria-hidden="true" />
              <div>
                <p className="font-medium">
                  {filtered ? "No materials match those filters" : "No materials yet"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {filtered
                    ? "Try a different search, or clear the filters."
                    : "Add the consumables the shop buys and uses up."}
                </p>
              </div>
              {filtered ? (
                <Link href="/inventory" className={cnButton()}>
                  Clear filters
                </Link>
              ) : null}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Material</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">In stock</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {materials.map((material) => {
                    const lowStock = needsReorder(
                      material.stock,
                      material.reorderLevel,
                    );

                    return (
                      <TableRow key={material.id}>
                        <TableCell>
                          <Link
                            href={`/inventory/${material.id}`}
                            className="font-medium hover:underline"
                          >
                            {material.name}
                          </Link>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {material.sku}
                        </TableCell>
                        <TableCell className="text-sm">
                          {material.category ?? (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          <span className={lowStock ? "font-semibold text-ink-yellow" : ""}>
                            {material.stock.toFixed(2)}
                          </span>
                          <span className="ml-1 text-xs text-muted-foreground">
                            {unitLabel(material.unit)}
                          </span>
                          {lowStock ? (
                            <span className="ml-2 rounded-full bg-ink-yellow-soft px-1.5 py-0.5 text-[0.65rem] font-semibold text-ink-yellow">
                              Low
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatPeso(material.costPerUnit)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={material.isActive ? "secondary" : "outline"}
                          >
                            {material.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Small helper so the secondary link buttons stay consistent. */
function cnButton(): string {
  return buttonVariants({ variant: "secondary", size: "sm" });
}

export default function InventoryPage({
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
      <MaterialList searchParams={searchParams} />
    </Suspense>
  );
}
