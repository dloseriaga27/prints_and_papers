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

import { createMaterialAction } from "../actions";
import { EMPTY_MATERIAL, MaterialForm } from "../material-form";

export const metadata: Metadata = {
  title: "Add material",
};

async function NewMaterialContent() {
  await requirePermission("inventory.adjust");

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
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Add material</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Material details</CardTitle>
          <CardDescription>
            Stock is a ledger, so any opening quantity is recorded as a movement
            rather than typed straight into a total.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MaterialForm
            action={createMaterialAction}
            values={EMPTY_MATERIAL}
            submitLabel="Add material"
            cancelHref="/inventory"
            includeOpeningStock
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function NewMaterialPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <NewMaterialContent />
    </Suspense>
  );
}
