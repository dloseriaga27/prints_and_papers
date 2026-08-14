import { Suspense } from "react";
import type { Metadata } from "next";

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
import * as defaults from "@/config/business-defaults";
import { hasPermission, requirePermission } from "@/lib/auth/dal";
import { formatPeso, formatUnits } from "@/lib/money";
import {
  getBusinessProfile,
  getCurrentTaxConfiguration,
  listDocumentSequences,
  listTaxPeriods,
  listTaxRates,
} from "@/lib/tax/config";
import { percentageTaxApplies } from "@/lib/tax/percentage-tax";
import {
  formatDate,
  nextWorkingDay,
  periodLabel,
  type PeriodKind,
} from "@/lib/tax/periods";
import { fullTin } from "@/lib/tax/tin";

import {
  BusinessProfileForm,
  type BusinessProfileFormValues,
} from "./business-profile-form";

export const metadata: Metadata = {
  title: "Settings",
};

const REGISTRATION_LABELS: Record<string, string> = {
  VAT: "VAT-registered",
  NON_VAT_PERCENTAGE: "Non-VAT (percentage tax)",
  VAT_EXEMPT: "VAT-exempt",
};

const AUTHORISATION_LABELS: Record<string, string> = {
  MANUAL_ATP: "Manual, BIR-printed (Authority to Print)",
  LOOSE_LEAF: "Loose-leaf (with permit)",
  CAS: "Computerised Accounting System",
  POS: "POS machine (with Permit to Use)",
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

function NotSet() {
  return <span className="text-muted-foreground">To be confirmed</span>;
}

async function BusinessProfileSection() {
  const profile = await getBusinessProfile();

  // When nothing is stored, the form opens pre-filled with the confirmed
  // registration details — but they are only suggestions in the input, never
  // written to the database until saved.
  const values: BusinessProfileFormValues = {
    registeredName: profile?.registeredName ?? defaults.REGISTERED_NAME,
    tradeName: profile?.tradeName ?? defaults.TRADE_NAME,
    tin: profile === null
      ? `${defaults.TIN}-${defaults.TIN_BRANCH_CODE}`
      : fullTin({ tin: profile.tin, branchCode: profile.branchCode }),
    rdoCode: profile?.rdoCode ?? "",
    addressLine1: profile?.addressLine1 ?? "",
    addressLine2: profile?.addressLine2 ?? "",
    barangay: profile?.barangay ?? "",
    city: profile?.city ?? "",
    province: profile?.province ?? "",
    postalCode: profile?.postalCode ?? "",
    contactPhone: profile?.contactPhone ?? "",
    contactEmail: profile?.contactEmail ?? "",
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Business profile</CardTitle>
        <CardDescription>
          The registration details that appear on every invoice and report.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <BusinessProfileForm values={values} isConfigured={profile !== null} />
      </CardContent>
    </Card>
  );
}

async function TaxConfigurationSection() {
  const [configuration, rates] = await Promise.all([
    getCurrentTaxConfiguration(),
    listTaxRates("PERCENTAGE_TAX"),
  ]);

  if (configuration === null) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tax configuration</CardTitle>
        </CardHeader>
        <CardContent>
          <Alert variant="destructive" role="alert">
            <AlertDescription>
              No tax configuration is in force. Sales cannot be recorded until
              one exists — run the seed or create one.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  const chargesTaxOnInvoices = configuration.registrationType === "VAT";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Tax configuration</CardTitle>
        <CardDescription>
          In force since {formatDate(configuration.effectiveFrom)}. Changes create
          a new version rather than overwriting this one, so past periods stay
          reproducible.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <dl className="grid gap-4 sm:grid-cols-2">
          <Field label="Registration">
            <Badge variant="secondary">
              {REGISTRATION_LABELS[configuration.registrationType] ??
                configuration.registrationType}
            </Badge>
          </Field>
          <Field label="Accounting period">
            {configuration.accountingPeriod === "CALENDAR"
              ? "Calendar year (January to December)"
              : `Fiscal year from month ${configuration.fiscalYearStartMonth}`}
          </Field>
          <Field label="Taxpayer type">
            {configuration.taxpayerType ?? <NotSet />}
          </Field>
          <Field label="Income tax regime">
            {configuration.incomeTaxRegime ?? <NotSet />}
          </Field>
          <Field label="Invoice authorisation">
            {configuration.invoiceAuthorisation === null ? (
              <NotSet />
            ) : (
              (AUTHORISATION_LABELS[configuration.invoiceAuthorisation] ??
                configuration.invoiceAuthorisation)
            )}
          </Field>
          <Field label="Invoice required above">
            {configuration.invoiceThreshold === null ? (
              <NotSet />
            ) : (
              formatPeso(configuration.invoiceThreshold)
            )}
          </Field>
          <div className="space-y-0.5 sm:col-span-2">
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              Invoice notice
            </dt>
            <dd className="text-sm font-medium">
              {configuration.invoiceNotice ?? <NotSet />}
            </dd>
          </div>
        </dl>

        {!chargesTaxOnInvoices ? (
          <Alert role="note">
            <AlertDescription>
              Under this registration no tax is added to an invoice line. The
              percentage tax is charged on the business&apos;s own gross sales for
              the quarter and comes out of the margin — it is never passed to the
              customer as a separate charge.
              {percentageTaxApplies(configuration)
                ? ""
                : " The recorded income tax regime means no percentage tax is due."}
            </AlertDescription>
          </Alert>
        ) : null}

        <div>
          <h3 className="mb-2 text-sm font-medium">Percentage tax rates</h3>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rate</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>Until</TableHead>
                  <TableHead>Basis</TableHead>
                  <TableHead>Legal basis</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rates.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-muted-foreground">
                      No rates recorded.
                    </TableCell>
                  </TableRow>
                ) : (
                  rates.map((rate) => (
                    <TableRow key={rate.id}>
                      <TableCell className="font-medium">
                        {formatUnits(rate.rate)}%
                      </TableCell>
                      <TableCell>{formatDate(rate.effectiveFrom)}</TableCell>
                      <TableCell>
                        {rate.effectiveTo === null ? (
                          <Badge>Current</Badge>
                        ) : (
                          formatDate(rate.effectiveTo)
                        )}
                      </TableCell>
                      <TableCell>
                        {rate.basis === "GROSS_SALES"
                          ? "Seller's gross sales"
                          : "Invoice line"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {rate.legalBasis ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

async function TaxPeriodsSection() {
  const periods = await listTaxPeriods(defaults.SEED_PERIOD_YEAR);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          Tax periods — {defaults.SEED_PERIOD_YEAR}
        </CardTitle>
        <CardDescription>
          Quarterly deadlines are the statutory 25th of the following month (BIR
          Form 2551Q). A deadline landing on a weekend moves to the next working
          day; declared holidays are not tracked, so verify against the BIR
          calendar.
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Period</TableHead>
              <TableHead>From</TableHead>
              <TableHead>To</TableHead>
              <TableHead>Statutory deadline</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {periods.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-muted-foreground">
                  No periods recorded.
                </TableCell>
              </TableRow>
            ) : (
              periods.map((period) => {
                const observed =
                  period.filingDeadline === null
                    ? null
                    : nextWorkingDay(period.filingDeadline);
                const shifted =
                  period.filingDeadline !== null &&
                  observed !== null &&
                  observed.getTime() !== period.filingDeadline.getTime();

                return (
                  <TableRow key={period.id}>
                    <TableCell className="font-medium">
                      {periodLabel(
                        period.kind as PeriodKind,
                        period.year,
                        period.sequence,
                      )}
                    </TableCell>
                    <TableCell>{formatDate(period.startDate)}</TableCell>
                    <TableCell>{formatDate(period.endDate)}</TableCell>
                    <TableCell>
                      {period.filingDeadline === null ? (
                        <NotSet />
                      ) : (
                        <>
                          {formatDate(period.filingDeadline)}
                          {shifted && observed !== null ? (
                            <span className="block text-xs text-muted-foreground">
                              weekend — on or after {formatDate(observed)}
                            </span>
                          ) : null}
                        </>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          period.status === "LOCKED" ? "default" : "secondary"
                        }
                      >
                        {period.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

async function DocumentSequencesSection() {
  const sequences = await listDocumentSequences();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Document numbering</CardTitle>
        <CardDescription>
          Numbers are issued server-side, one at a time, inside the transaction
          that creates the document. An authorised range is enforced when one is
          recorded.
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Document</TableHead>
              <TableHead>Next number</TableHead>
              <TableHead>Authorised range</TableHead>
              <TableHead>ATP</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sequences.map((sequence) => (
              <TableRow key={sequence.id}>
                <TableCell className="font-medium">
                  {sequence.documentType.replaceAll("_", " ")}
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {sequence.prefix}
                  {String(sequence.nextNumber).padStart(sequence.padding, "0")}
                </TableCell>
                <TableCell>
                  {sequence.rangeStart === null || sequence.rangeEnd === null ? (
                    <span className="text-muted-foreground">
                      Unbounded (system-generated)
                    </span>
                  ) : (
                    `${sequence.rangeStart} – ${sequence.rangeEnd}`
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {sequence.atpNumber ?? "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

async function SettingsContent() {
  await requirePermission("settings.manage");

  // Tax details are a separate permission: an office manager may maintain the
  // address without seeing the tax configuration.
  const canViewTax = await hasPermission("tax.view");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Business registration, tax configuration and document numbering.
        </p>
      </div>

      <BusinessProfileSection />

      {canViewTax ? (
        <>
          <TaxConfigurationSection />
          <TaxPeriodsSection />
          <DocumentSequencesSection />
        </>
      ) : null}
    </div>
  );
}

function SettingsFallback() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-72" />
      </div>
      <Skeleton className="h-96" />
      <Skeleton className="h-64" />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <SettingsContent />
    </Suspense>
  );
}
