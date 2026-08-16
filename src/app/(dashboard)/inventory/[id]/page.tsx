import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Pencil, TriangleAlert } from "lucide-react";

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
import { MOVEMENT_LABELS, unitLabel as toUnitLabel } from "@/lib/inventory/labels";
import { needsReorder } from "@/lib/inventory/movements";
import { getMaterial } from "@/lib/inventory/queries";
import { formatPeso } from "@/lib/money";

import { MovementForm } from "./movement-form";
import { ReverseButton } from "./reverse-button";

export const metadata: Metadata = {
  title: "Material",
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

async function MaterialDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("inventory.view");

  const { id } = await params;
  const material = await getMaterial(id);

  if (material === null) {
    notFound();
  }

  const canManage = await hasPermission("inventory.adjust");
  const canReceive = await hasPermission("inventory.receive");
  const unitLabel = toUnitLabel(material.unit);
  const low = needsReorder(material.stock, material.reorderLevel);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/inventory"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Materials
        </Link>

        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {material.name}
            </h1>
            <p className="text-sm text-muted-foreground">
              <span className="font-mono">{material.sku}</span>
              {material.category === null ? null : ` · ${material.category}`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant={material.isActive ? "default" : "outline"}>
              {material.isActive ? "Active" : "Inactive"}
            </Badge>
            {canManage ? (
              <Link
                href={`/inventory/${material.id}/edit`}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                <Pencil aria-hidden="true" />
                Edit
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-base">On hand</CardTitle>
            <CardDescription>
              The sum of every movement below — not a stored number.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-baseline gap-2">
              <span
                className={`text-4xl font-bold tabular-nums tracking-tight ${low ? "text-ink-yellow" : ""}`}
              >
                {material.stock.toFixed(2)}
              </span>
              <span className="text-sm text-muted-foreground">{unitLabel}</span>
            </div>

            {low ? (
              <p className="flex items-start gap-2 rounded-field bg-ink-yellow-soft p-3 text-xs text-ink-yellow">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                At or below the reorder level of{" "}
                {material.reorderLevel.toFixed(2)} {unitLabel}.
              </p>
            ) : null}

            <dl className="grid gap-4 sm:grid-cols-2">
              <Field label="Cost per unit">
                {formatPeso(material.costPerUnit)}
              </Field>
              <Field label="Reorder level">
                {material.reorderLevel.toFixed(2)} {unitLabel}
              </Field>
              <Field label="Stock value">
                {formatPeso(material.stock.mul(material.costPerUnit))}
              </Field>
              <Field label="Added by">
                {material.createdBy?.name ?? "—"}
              </Field>
            </dl>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Record a movement</CardTitle>
            <CardDescription>
              Stock is never edited directly. Every change is a new line in the
              ledger, and nothing is ever removed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canManage || canReceive ? (
              <MovementForm materialId={material.id} unitLabel={unitLabel} />
            ) : (
              <p className="text-sm text-muted-foreground">
                You do not have permission to change stock.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Stock ledger</CardTitle>
          <CardDescription>
            Newest first. A correction is a reversal — the original line stays.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {material.movements.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No movements yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Movement</TableHead>
                  <TableHead className="text-right">Change</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>By</TableHead>
                  {canManage ? <TableHead /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {material.movements.map((movement) => {
                  const outward = movement.quantity.isNegative();
                  const reversed = movement.reversedBy !== null;

                  return (
                    <TableRow key={movement.id} className={reversed ? "opacity-60" : ""}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {movement.createdAt.toISOString().slice(0, 16).replace("T", " ")}
                      </TableCell>
                      <TableCell className="text-sm">
                        {MOVEMENT_LABELS[movement.type]}
                        {reversed ? (
                          <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-[0.6rem] font-semibold uppercase text-muted-foreground">
                            Reversed
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell
                        className={`text-right font-medium tabular-nums ${outward ? "text-destructive" : "text-success"}`}
                      >
                        {outward ? "" : "+"}
                        {movement.quantity.toFixed(2)}
                      </TableCell>
                      <TableCell className="max-w-56 truncate text-sm text-muted-foreground">
                        {movement.reason ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {movement.createdBy?.name ?? "—"}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          {reversed || movement.type === "REVERSAL" ? null : (
                            <ReverseButton
                              materialId={material.id}
                              movementId={movement.id}
                            />
                          )}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function MaterialPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <MaterialDetail params={params} />
    </Suspense>
  );
}
