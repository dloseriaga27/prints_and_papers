import "server-only";

import { cache } from "react";

import type { TaxRateKind } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";
import type { TaxInput } from "@/lib/pricing";

import { TaxError } from "./errors";
import { resolveLineTax } from "./line-tax";
import { manilaDate } from "./periods";

/**
 * Reads of the business and tax configuration.
 *
 * Nothing here has an opinion about the tax regime — every value comes from the
 * database, resolved as of a date, so a report for a past quarter reproduces the
 * configuration that was in force then rather than today's.
 *
 * The `at` parameter is always converted to a *Manila* calendar day, because the
 * effective-date columns are `DATE` and the business day is UTC+8. A sale at
 * 08:00 on 1 April Manila time is 1 April, not 31 March.
 */

/** The single business profile, or `null` before it is configured. */
export const getBusinessProfile = cache(async () => {
  return prisma.businessProfile.findFirst();
});

/** Every tax rate of a kind, newest first. For the settings screen. */
export async function listTaxRates(kind?: TaxRateKind) {
  return prisma.taxRate.findMany({
    where: kind === undefined ? {} : { kind },
    orderBy: [{ kind: "asc" }, { effectiveFrom: "desc" }],
  });
}

/** Periods for a year, quarters before the annual period. */
export async function listTaxPeriods(year: number) {
  return prisma.taxPeriod.findMany({
    where: { year },
    orderBy: [{ kind: "desc" }, { sequence: "asc" }],
  });
}

export async function listDocumentSequences() {
  return prisma.documentSequence.findMany({ orderBy: { documentType: "asc" } });
}

/** The tax configuration version in force on a given instant. */
export async function getTaxConfigurationAt(at: Date) {
  const on = manilaDate(at);

  return prisma.taxConfiguration.findFirst({
    where: {
      effectiveFrom: { lte: on },
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: on } }],
    },
    orderBy: { effectiveFrom: "desc" },
  });
}

export const getCurrentTaxConfiguration = cache(async () => {
  return getTaxConfigurationAt(new Date());
});

/** Like `getTaxConfigurationAt`, but refuses to guess when nothing is set up. */
export async function requireTaxConfigurationAt(at: Date) {
  const configuration = await getTaxConfigurationAt(at);

  if (configuration === null) {
    throw new TaxError(
      "NO_CONFIGURATION_IN_EFFECT",
      `No tax configuration is in force on ${manilaDate(at).toISOString().slice(0, 10)}. Configure it in Settings before recording sales.`,
    );
  }

  return configuration;
}

/** The rate of a given kind in force on an instant, or `null`. */
export async function getTaxRateAt(kind: TaxRateKind, at: Date) {
  const on = manilaDate(at);

  return prisma.taxRate.findFirst({
    where: {
      kind,
      effectiveFrom: { lte: on },
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: on } }],
    },
    orderBy: { effectiveFrom: "desc" },
  });
}

export async function requireTaxRateAt(kind: TaxRateKind, at: Date) {
  const rate = await getTaxRateAt(kind, at);

  if (rate === null) {
    throw new TaxError(
      "NO_RATE_IN_EFFECT",
      `No ${kind} rate is in force on ${manilaDate(at).toISOString().slice(0, 10)}.`,
    );
  }

  return rate;
}

/**
 * The tax to apply to an invoice line, as of a date.
 *
 * This is what POS and orders call. Under the current non-VAT registration it
 * returns `NON_TAXABLE` for every line — the percentage tax is the seller's and
 * is computed per period, not per line. See `resolveLineTax`.
 */
export async function getLineTaxAt(at: Date): Promise<TaxInput> {
  const configuration = await requireTaxConfigurationAt(at);

  if (configuration.registrationType !== "VAT") {
    return resolveLineTax(configuration.registrationType);
  }

  const vat = await requireTaxRateAt("VAT", at);

  return resolveLineTax("VAT", vat.rate);
}
