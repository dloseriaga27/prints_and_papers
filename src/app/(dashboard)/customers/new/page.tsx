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

import { createCustomerAction } from "../actions";
import { CustomerForm, EMPTY_CUSTOMER } from "../customer-form";

export const metadata: Metadata = {
  title: "Add customer",
};

async function NewCustomerContent() {
  await requirePermission("customers.create");

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/customers"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Customers
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Add customer
        </h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Customer details</CardTitle>
          <CardDescription>
            A customer code is assigned automatically when you save.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CustomerForm
            action={createCustomerAction}
            values={EMPTY_CUSTOMER}
            submitLabel="Add customer"
            cancelHref="/customers"
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function NewCustomerPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <NewCustomerContent />
    </Suspense>
  );
}
