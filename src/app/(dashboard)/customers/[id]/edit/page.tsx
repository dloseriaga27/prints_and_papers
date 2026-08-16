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
import { displayName } from "@/lib/customers/display";
import { getCustomer } from "@/lib/customers/queries";
import { fullTin } from "@/lib/tax/tin";

import { updateCustomerAction } from "../../actions";
import {
  CustomerForm,
  type CustomerFormValues,
} from "../../customer-form";

export const metadata: Metadata = {
  title: "Edit customer",
};

async function EditCustomerContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("customers.update");

  // Awaited inside the Suspense boundary — see the detail page for why.
  const { id } = await params;
  const customer = await getCustomer(id);

  if (customer === null) {
    notFound();
  }

  const values: CustomerFormValues = {
    type: customer.type,
    firstName: customer.firstName ?? "",
    lastName: customer.lastName ?? "",
    companyName: customer.companyName ?? "",
    contactPerson: customer.contactPerson ?? "",
    email: customer.email ?? "",
    phone: customer.phone ?? "",
    addressLine1: customer.addressLine1 ?? "",
    addressLine2: customer.addressLine2 ?? "",
    barangay: customer.barangay ?? "",
    city: customer.city ?? "",
    province: customer.province ?? "",
    postalCode: customer.postalCode ?? "",
    tin:
      customer.tin === null
        ? ""
        : fullTin({
            tin: customer.tin,
            branchCode: customer.branchCode ?? "00000",
          }),
    notes: customer.notes ?? "",
    status: customer.status,
  };

  // The id is bound on the server, so the form cannot be re-pointed at another
  // customer by editing the markup.
  const action = updateCustomerAction.bind(null, customer.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/customers/${customer.id}`}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {displayName(customer)}
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Edit customer
        </h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <span className="font-mono text-sm">{customer.customerCode}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <CustomerForm
            action={action}
            values={values}
            submitLabel="Save changes"
            cancelHref={`/customers/${customer.id}`}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function EditCustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <EditCustomerContent params={params} />
    </Suspense>
  );
}
