import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { AlertTriangle, FileText } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth/dal";
import { listSellableProducts } from "@/lib/catalog/queries";
import { displayName } from "@/lib/customers/display";
import { listCustomers } from "@/lib/customers/queries";
import { getComplianceSnapshot } from "@/lib/dashboard/queries";
import { getWalkInCustomer } from "@/lib/pos/queries";
import { getLineTaxAt } from "@/lib/tax/config";

import { PosTerminal } from "./pos-terminal";

export const metadata: Metadata = {
  title: "Point of sale",
};

async function Terminal() {
  await requirePermission("pos.create");
  await connection();

  const [customers, products, walkIn, compliance, tax] = await Promise.all([
    listCustomers({
      search: "",
      type: null,
      status: "ACTIVE",
      includeArchived: false,
      sort: "name",
      direction: "asc",
      page: 1,
      pageSize: 500,
    }),
    listSellableProducts(),
    getWalkInCustomer(),
    getComplianceSnapshot(),
    // Resolved here rather than assumed in the browser: under the current
    // non-VAT registration nothing is added to a line, but the terminal's
    // preview follows the configuration rather than hard-coding zero.
    getLineTaxAt(new Date()),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Point of sale</h1>
          <p className="text-sm text-muted-foreground">
            Prices come from the catalogue when the sale is completed.
          </p>
        </div>
        <Link href="/pos/sales" className={buttonVariants({ variant: "outline" })}>
          <FileText aria-hidden="true" />
          Today&rsquo;s sales
        </Link>
      </div>

      {/*
        The one thing that stops a sale dead: under BIR-printed booklets with no
        recorded serial range, no document number can be issued, so the whole
        transaction fails. Better to say so before the cart is built.
      */}
      {compliance.invoiceNumberingBlocked ? (
        <Alert variant="destructive" role="alert">
          <AlertTriangle aria-hidden="true" />
          <AlertDescription>
            No sale can be completed: invoices come from BIR-printed booklets and
            the Authority to Print serial range has not been recorded.{" "}
            <Link href="/settings" className="font-medium underline">
              Add it in Settings
            </Link>
            .
          </AlertDescription>
        </Alert>
      ) : null}

      {compliance.supplementaryDocumentInUse ? (
        <Alert role="status" className="border-warning/40 bg-warning-soft">
          <FileText aria-hidden="true" />
          <AlertDescription>
            Each sale issues an{" "}
            <span className="font-medium">Acknowledgement Receipt</span> — a
            supplementary document, not a BIR sales invoice, and not valid for a
            buyer&rsquo;s claim of input tax.
          </AlertDescription>
        </Alert>
      ) : null}

      <PosTerminal
        customers={customers.customers.map((customer) => ({
          id: customer.id,
          label: `${displayName(customer)} (${customer.customerCode})`,
        }))}
        products={products.map((product) => ({
          id: product.id,
          sku: product.sku,
          name: product.name,
          pricingType: product.pricingType,
          dimensionUnit: product.dimensionUnit,
          priceUnit: product.priceUnit,
          price: product.price?.toFixed(2) ?? "0.00",
          categoryId: product.category?.id ?? null,
          categoryName: product.category?.name ?? null,
          categorySort: product.category?.sortOrder ?? null,
        }))}
        walkInCustomerId={walkIn?.id ?? null}
        lineTax={{
          rate: tax.category === "TAXABLE" ? String(tax.rate ?? "0") : "0",
          inclusive: tax.inclusive ?? false,
        }}
      />
    </div>
  );
}

export default function PosPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-[32rem]" />
        </div>
      }
    >
      <Terminal />
    </Suspense>
  );
}
