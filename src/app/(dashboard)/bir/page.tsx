import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { AlertTriangle, CalendarClock, Info, Lock } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { requirePermission } from "@/lib/auth/dal";
import {
  getQuarterlyReturn,
  listQuartersWithSales,
  parseQuarterParams,
} from "@/lib/bir/queries";
import { displayName } from "@/lib/customers/display";
import { SALES_DOCUMENT_LABELS } from "@/lib/documents/sales-document";
import { formatPeso } from "@/lib/money";
import { formatDate } from "@/lib/tax/periods";
import { fullTin } from "@/lib/tax/tin";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "BIR reporting",
};

const QUARTERS = [1, 2, 3, 4] as const;

/** One line of the return, named as the form names it. */
function Line({
  label,
  value,
  note,
  emphasis,
}: {
  label: string;
  value: string;
  note?: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4 py-1.5",
        emphasis && "border-t pt-2 text-base font-bold",
      )}
    >
      <dt className={emphasis ? "" : "text-sm text-muted-foreground"}>
        {label}
        {note === undefined ? null : (
          <span className="block text-xs text-muted-foreground">{note}</span>
        )}
      </dt>
      <dd className="tabular-nums whitespace-nowrap">{value}</dd>
    </div>
  );
}

async function Bir({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("tax.view");

  // "Which quarter is it" is a request-time answer.
  await connection();

  const selection = parseQuarterParams(await searchParams, new Date());
  const [data, years] = await Promise.all([
    getQuarterlyReturn(selection),
    listQuartersWithSales(),
  ]);

  const yearOptions = [
    ...new Set([selection.year, new Date().getUTCFullYear(), ...years]),
  ].sort((a, b) => b - a);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">BIR reporting</h1>
        <p className="text-sm text-muted-foreground">
          Quarterly Percentage Tax Return (2551Q) worksheet ·{" "}
          {data.range.startDate} to {data.range.endDate}
        </p>
      </div>

      {/*
        Stated once, prominently, and never softened. The application produces
        BIR-ready records; it does not file anything and must not imply that it
        does (CLAUDE.md — "Tax / BIR").
      */}
      <Alert role="status" className="border-warning/40 bg-warning-soft">
        <Info aria-hidden="true" />
        <AlertDescription>
          <span className="font-medium">
            This is a worksheet, not a filing.
          </span>{" "}
          The figures below are prepared from this system&rsquo;s own records so
          they can be checked and keyed into eBIRForms, or handed to your
          accountant. Nothing here is transmitted to the BIR, and nothing here
          replaces your accountant&rsquo;s review.
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-field border p-0.5">
          {QUARTERS.map((quarter) => (
            <Link
              key={quarter}
              href={`/bir?year=${selection.year}&quarter=${quarter}`}
              className={cn(
                "rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors",
                quarter === selection.quarter
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Q{quarter}
            </Link>
          ))}
        </div>

        <div className="flex flex-wrap gap-1">
          {yearOptions.slice(0, 5).map((year) => (
            <Link
              key={year}
              href={`/bir?year=${year}&quarter=${selection.quarter}`}
              className={cn(
                "rounded-field border px-3 py-1.5 text-xs font-medium transition-colors",
                year === selection.year
                  ? "border-primary/40 bg-muted"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {year}
            </Link>
          ))}
        </div>
      </div>

      {data.blockers.map((blocker) => (
        <Alert
          key={blocker.code}
          variant={blocker.severity === "blocking" ? "destructive" : undefined}
          role={blocker.severity === "blocking" ? "alert" : "status"}
          className={
            blocker.severity === "blocking"
              ? undefined
              : "border-warning/40 bg-warning-soft"
          }
        >
          <AlertTriangle aria-hidden="true" />
          <AlertDescription>
            {blocker.message}{" "}
            {blocker.code === "REGIME_UNKNOWN" || blocker.code === "NO_RDO" ? (
              <Link href="/settings" className="font-medium underline">
                Record it in Settings
              </Link>
            ) : null}
          </AlertDescription>
        </Alert>
      ))}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">
              BIR Form 2551Q — {data.selection.year} Q{data.selection.quarter}
            </CardTitle>
            <CardDescription>
              Gross sales come from the documents issued in the quarter, voided
              ones excluded — the same basis as the sales figure on Reports.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.return_ === null ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No return is computed while the problems above stand.
              </p>
            ) : (
              <dl>
                <Line
                  label="Alphanumeric Tax Code (ATC)"
                  value={data.return_.atc}
                  note="Percentage tax under NIRC Sec. 116"
                />
                <Line
                  label="Taxable Amount"
                  value={formatPeso(data.return_.taxableAmount)}
                  note={`${data.documents.length} document${data.documents.length === 1 ? "" : "s"} issued`}
                />
                <Line
                  label="Tax Rate"
                  value={`${data.return_.taxRate.toFixed(2)}%`}
                  note={data.rate?.legalBasis ?? undefined}
                />
                <Line
                  label="Tax Due"
                  value={formatPeso(data.return_.taxDue)}
                />
                <Line
                  label="Less: Creditable Percentage Tax Withheld"
                  value={formatPeso(data.return_.creditableWithheld)}
                  note="Not tracked yet — enter on the return if you hold a 2307"
                />
                <Line
                  label="Tax Still Payable"
                  value={formatPeso(data.return_.taxStillPayable)}
                />
                <Line
                  label="Add: Penalties"
                  value={formatPeso(data.return_.totalPenalties)}
                  note="Surcharge, interest and compromise — nil unless filed late"
                />
                <Line
                  label="Total Amount Payable"
                  value={formatPeso(data.return_.totalAmountPayable)}
                  emphasis
                />
              </dl>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Filing</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.deadline === null ? (
                <p className="text-sm text-muted-foreground">
                  No period is set up for this quarter, so no deadline is
                  recorded.
                </p>
              ) : (
                <>
                  <div className="flex items-start gap-2">
                    <CalendarClock
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-medium">
                        {formatDate(data.deadline.statutory)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Statutory: 25th of the month after the quarter closes.
                      </p>
                      {data.deadline.observed.getTime() !==
                      data.deadline.statutory.getTime() ? (
                        <p className="text-xs font-medium text-ink-yellow">
                          Falls on a weekend — file on or after{" "}
                          {formatDate(data.deadline.observed)}.
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/*
                    Holidays are not tracked, and a deadline that silently
                    ignores one is worse than one that admits the gap.
                  */}
                  <p className="text-xs text-muted-foreground">
                    Weekends are accounted for; declared holidays are not.
                    Check the BIR calendar before relying on the observed date.
                  </p>
                </>
              )}

              {data.period === null ? null : (
                <div className="flex items-center gap-2 border-t pt-3">
                  <Badge
                    variant={
                      data.period.status === "LOCKED" ? "default" : "outline"
                    }
                  >
                    {data.period.status === "LOCKED" ? (
                      <Lock className="size-3" aria-hidden="true" />
                    ) : null}
                    {data.period.status}
                  </Badge>
                  {data.period.lockedAt === null ? null : (
                    <span className="text-xs text-muted-foreground">
                      Locked by {data.period.lockedBy?.name ?? "—"} on{" "}
                      {formatDate(data.period.lockedAt)}
                    </span>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Taxpayer</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              {data.profile === null ? (
                <p className="text-muted-foreground">
                  The business profile is not set up.
                </p>
              ) : (
                <>
                  <p className="font-medium">{data.profile.registeredName}</p>
                  {data.profile.tradeName === null ? null : (
                    <p className="text-muted-foreground">
                      {data.profile.tradeName}
                    </p>
                  )}
                  <p className="font-mono text-xs">
                    TIN{" "}
                    {fullTin({
                      tin: data.profile.tin,
                      branchCode: data.profile.branchCode,
                    })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    RDO {data.profile.rdoCode ?? "not recorded"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      data.profile.addressLine1,
                      data.profile.barangay,
                      data.profile.city,
                      data.profile.province,
                    ]
                      .filter(
                        (part): part is string => part !== null && part !== "",
                      )
                      .join(", ")}
                  </p>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Documents issued in the quarter
          </CardTitle>
          <CardDescription>
            The record behind the taxable amount. Every figure above is the sum
            of these lines, and each one is traceable to its order.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {data.documents.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Nothing was issued in this quarter.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Number</TableHead>
                  <TableHead>Issued</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead className="text-right">Gross</TableHead>
                  <TableHead className="text-right">Discount</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.documents.map((document) => (
                  <TableRow key={document.id}>
                    <TableCell>
                      <Link
                        href={`/pos/receipt/${document.id}`}
                        className="font-mono text-xs hover:underline"
                      >
                        {document.documentNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="text-sm whitespace-nowrap">
                      {formatDate(document.issuedAt)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {SALES_DOCUMENT_LABELS[document.documentType]}
                    </TableCell>
                    <TableCell className="text-sm">
                      {document.buyerName ?? displayName(document.customer)}
                      {document.customer.tin === null ? null : (
                        <span className="block font-mono text-xs text-muted-foreground">
                          {document.customer.tin}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatPeso(document.subtotal)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {document.discountTotal.isZero()
                        ? "—"
                        : `-${formatPeso(document.discountTotal)}`}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums whitespace-nowrap">
                      {formatPeso(document.total)}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell colSpan={6} className="text-right font-semibold">
                    Gross sales for the quarter
                  </TableCell>
                  <TableCell className="text-right font-bold tabular-nums whitespace-nowrap">
                    {formatPeso(data.grossSales)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function BirPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-96" />
        </div>
      }
    >
      <Bir searchParams={searchParams} />
    </Suspense>
  );
}
