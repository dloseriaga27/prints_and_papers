import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { hasPermission, requirePermission } from "@/lib/auth/dal";
import { displayName, formatAddress } from "@/lib/customers/display";
import { SALES_DOCUMENT_LABELS } from "@/lib/documents/sales-document";
import { formatPeso, formatUnits } from "@/lib/money";
import { getSalesDocument } from "@/lib/pos/queries";
import { getBusinessProfile } from "@/lib/tax/config";
import { fullTin } from "@/lib/tax/tin";

import { VoidDocumentButton } from "./void-button";

export const metadata: Metadata = {
  title: "Receipt",
};

const METHOD_LABELS: Record<string, string> = {
  CASH: "Cash",
  GCASH: "GCash",
  MAYA: "Maya",
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  SHOPEE: "Shopee",
  TIKTOK_SHOP: "TikTok Shop",
  OTHER: "Other",
};

async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("invoices.view");

  const { id } = await params;
  const [document, profile, canVoid] = await Promise.all([
    getSalesDocument(id),
    getBusinessProfile(),
    hasPermission("invoices.void"),
  ]);

  if (document === null) {
    notFound();
  }

  const voided = document.voidedAt !== null;
  const paid = document.payments
    .filter((payment) => payment.status === "COMPLETED")
    .reduce((sum, payment) => sum.plus(payment.amount), document.total.mul(0));
  const balance = document.total.minus(paid);

  /*
    What the counter was told wins over the customer record it was booked
    against: a walk-in sale sits on the shared walk-in row, and "Walk-in
    customer" is not who bought the tarpaulin.
  */
  const buyer = document.buyerName ?? displayName(document.customer);
  const address = document.buyerAddress ?? formatAddress(document.customer);

  return (
    <div className="space-y-4">
      {/* Chrome — hidden when printed, so the paper is just the document. */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/pos/sales"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Sales
        </Link>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/orders/${document.order.id}`}
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            View order
          </Link>
          {canVoid && !voided ? (
            <VoidDocumentButton
              documentId={document.id}
              documentNumber={document.documentNumber}
            />
          ) : null}
        </div>
      </div>

      <article className="mx-auto max-w-2xl rounded-card border bg-card p-8 print:border-0 print:p-0 print:shadow-none">
        {voided ? (
          <p className="mb-6 rounded-field border border-destructive/40 bg-ink-magenta-soft p-3 text-center text-sm font-bold uppercase tracking-wide text-destructive">
            Voided
            {document.voidedReason === null
              ? ""
              : ` — ${document.voidedReason}`}
          </p>
        ) : null}

        <header className="text-center">
          <h1 className="text-lg font-bold">
            {profile?.registeredName ?? "Prints and Papers"}
          </h1>
          {profile?.tradeName === null || profile?.tradeName === undefined ? null : (
            <p className="text-sm text-muted-foreground">{profile.tradeName}</p>
          )}
          {profile === null ? null : (
            <p className="mt-1 text-xs text-muted-foreground">
              {[
                profile.addressLine1,
                profile.barangay,
                profile.city,
                profile.province,
              ]
                .filter((part): part is string => part !== null && part !== "")
                .join(", ")}
            </p>
          )}
          {profile === null ? null : (
            <p className="text-xs text-muted-foreground">
              TIN{" "}
              {fullTin({ tin: profile.tin, branchCode: profile.branchCode })}
            </p>
          )}

          <p className="mt-4 text-sm font-semibold uppercase tracking-wide">
            {SALES_DOCUMENT_LABELS[document.documentType]}
          </p>
          <p className="font-mono text-lg font-bold">
            {document.documentNumber}
          </p>
        </header>

        <dl className="mt-6 grid grid-cols-2 gap-2 border-y py-3 text-xs">
          <div>
            <dt className="text-muted-foreground">Issued</dt>
            <dd>{document.issuedAt.toISOString().slice(0, 10)}</dd>
          </div>
          <div className="text-right">
            <dt className="text-muted-foreground">Order</dt>
            <dd className="font-mono">{document.order.orderNumber}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted-foreground">Customer</dt>
            <dd className="font-medium">{buyer}</dd>
            {document.buyerPhone === null ? null : (
              <dd>{document.buyerPhone}</dd>
            )}
            {address === "" ? null : <dd>{address}</dd>}
            {document.customer.tin === null ? null : (
              <dd>
                TIN{" "}
                {fullTin({
                  tin: document.customer.tin,
                  branchCode: document.customer.branchCode ?? "00000",
                })}
              </dd>
            )}
          </div>
        </dl>

        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="pb-1 font-medium">Item</th>
              <th className="pb-1 text-right font-medium">Qty</th>
              <th className="pb-1 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {document.order.items.map((item) => (
              <tr key={item.id} className="align-top">
                <td className="py-1.5">
                  {item.productName}
                  <span className="block text-xs text-muted-foreground">
                    {formatUnits(item.billableUnits)} {item.billableUnitLabel} @{" "}
                    {formatPeso(item.unitPrice)}
                    {item.discountAmount.isZero()
                      ? ""
                      : ` · less ${formatPeso(item.discountAmount)}`}
                  </span>
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {formatUnits(item.quantity)}
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {formatPeso(item.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="mt-4 space-y-1 border-t pt-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">{formatPeso(document.subtotal)}</dd>
          </div>
          {document.discountTotal.isZero() ? null : (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Discount</dt>
              <dd className="tabular-nums">
                -{formatPeso(document.discountTotal)}
              </dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Tax</dt>
            <dd className="tabular-nums">{formatPeso(document.taxTotal)}</dd>
          </div>
          <div className="flex justify-between border-t pt-1 text-base font-bold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatPeso(document.total)}</dd>
          </div>
        </dl>

        <dl className="mt-4 space-y-1 border-t pt-3 text-sm">
          {document.payments.map((payment) => (
            <div key={payment.id} className="flex justify-between">
              <dt className="text-muted-foreground">
                {METHOD_LABELS[payment.method] ?? payment.method}
                {payment.referenceNumber === null
                  ? ""
                  : ` · ${payment.referenceNumber}`}
                {payment.status === "VOIDED" ? " (voided)" : ""}
              </dt>
              <dd
                className={`tabular-nums ${payment.status === "VOIDED" ? "line-through" : ""}`}
              >
                {formatPeso(payment.amount)}
              </dd>
            </div>
          ))}
          {balance.isZero() ? null : (
            <div className="flex justify-between font-semibold">
              <dt>Balance</dt>
              <dd className="tabular-nums">{formatPeso(balance)}</dd>
            </div>
          )}
        </dl>

        {/*
          The regulatory notice, copied onto the document when it was issued
          rather than read from today's configuration — a reprint has to match
          the paper the customer was handed.
        */}
        {document.notice === null ? null : (
          <p className="mt-6 text-center text-xs font-bold uppercase tracking-wide">
            {document.notice}
          </p>
        )}

        {document.documentType === "ACKNOWLEDGEMENT_RECEIPT" ? (
          <p className="mt-2 text-center text-[0.65rem] text-muted-foreground">
            This is a supplementary document. It is not a BIR sales invoice.
          </p>
        ) : null}

        <footer className="mt-6 text-center text-[0.65rem] text-muted-foreground">
          Issued by {document.createdBy?.name ?? "—"}
        </footer>
      </article>
    </div>
  );
}

export default function ReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-2xl" />}>
      <Receipt params={params} />
    </Suspense>
  );
}
