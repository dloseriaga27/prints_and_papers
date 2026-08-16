import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { resolveRange } from "@/lib/reports/range";
import { getBusinessProfile, getTaxConfigurationAt, getTaxRateAt } from "@/lib/tax/config";
import {
  manilaCalendarDate,
  nextWorkingDay,
  periodBounds,
} from "@/lib/tax/periods";

import { compute2551Q, findBlockers, type FilingBlocker } from "./return-2551q";

/**
 * BIR reporting reads.
 *
 * Gross sales come from the documents *issued* in the quarter, voided ones
 * excluded — the same basis as the sales figure on `/reports`, so the two can
 * never disagree. If a report and a return for the same quarter showed
 * different numbers, neither would be trustworthy.
 *
 * Everything is resolved **as of the period**, not as of today: the tax
 * configuration, the rate, and therefore the liability. A return for a 2022
 * quarter computes at the rate that applied in 2022.
 */

export type QuarterSelection = { year: number; quarter: number };

export function parseQuarterParams(
  raw: Record<string, string | string[] | undefined>,
  now: Date,
): QuarterSelection {
  const value = (key: string): string | undefined => {
    const found = raw[key];

    return Array.isArray(found) ? found[0] : found;
  };

  const { year: currentYear, month } = manilaCalendarDate(now);

  const year = Number.parseInt(value("year") ?? "", 10);
  const quarter = Number.parseInt(value("quarter") ?? "", 10);

  return {
    year:
      Number.isInteger(year) && year >= 2000 && year <= 2100
        ? year
        : currentYear,
    quarter:
      Number.isInteger(quarter) && quarter >= 1 && quarter <= 4
        ? quarter
        : Math.floor((month - 1) / 3) + 1,
  };
}

export type BirQuarter = Awaited<ReturnType<typeof getQuarterlyReturn>>;

export async function getQuarterlyReturn(selection: QuarterSelection) {
  const profile = await getBusinessProfile();
  const fiscalStart = 1;

  const bounds = periodBounds(
    "QUARTERLY",
    selection.year,
    selection.quarter,
    fiscalStart,
  );

  // The same range resolver the reports use, so the two agree by construction.
  const range = resolveRange("QUARTER", bounds.startDate, fiscalStart);

  // Resolved as of the period's *last* day: that is the configuration and rate
  // the quarter was lived under.
  const asOf = new Date(range.end.getTime() - 1);

  const [configuration, rate, period, documents] = await Promise.all([
    getTaxConfigurationAt(asOf),
    getTaxRateAt("PERCENTAGE_TAX", asOf),
    prisma.taxPeriod.findUnique({
      where: {
        kind_year_sequence: {
          kind: "QUARTERLY",
          year: selection.year,
          sequence: selection.quarter,
        },
      },
      select: {
        id: true,
        status: true,
        filingDeadline: true,
        lockedAt: true,
        lockedBy: { select: { name: true } },
      },
    }),
    prisma.salesDocument.findMany({
      where: {
        issuedAt: { gte: range.start, lt: range.end },
        voidedAt: null,
      },
      orderBy: { issuedAt: "asc" },
      select: {
        id: true,
        documentNumber: true,
        documentType: true,
        issuedAt: true,
        subtotal: true,
        discountTotal: true,
        taxTotal: true,
        total: true,
        buyerName: true,
        customer: {
          select: {
            firstName: true,
            lastName: true,
            companyName: true,
            tin: true,
          },
        },
      },
    }),
  ]);

  const grossSales = documents.reduce(
    (sum, document) => sum.plus(document.total),
    new Prisma.Decimal(0),
  );

  const blockers: FilingBlocker[] = findBlockers({
    configuration,
    ratePercent: rate?.rate ?? null,
    profile,
  });

  const blocked = blockers.some((blocker) => blocker.severity === "blocking");

  return {
    selection,
    range,
    bounds,
    profile,
    configuration,
    rate,
    period,
    deadline:
      period?.filingDeadline == null
        ? null
        : {
            statutory: period.filingDeadline,
            observed: nextWorkingDay(period.filingDeadline),
          },
    documents,
    grossSales,
    blockers,
    blocked,
    // Only computed when nothing blocks it. A figure produced under a broken
    // configuration would be worse than no figure — someone would key it in.
    return_:
      blocked || rate === null
        ? null
        : compute2551Q(grossSales, rate.rate, bounds),
  };
}

/** Quarters that have any sales, newest first. Drives the year picker. */
export async function listQuartersWithSales(): Promise<number[]> {
  const rows = await prisma.salesDocument.findMany({
    where: { voidedAt: null },
    orderBy: { issuedAt: "asc" },
    select: { issuedAt: true },
    take: 5000,
  });

  const years = new Set(
    rows.map((row) => manilaCalendarDate(row.issuedAt).year),
  );

  return [...years].sort((a, b) => b - a);
}
