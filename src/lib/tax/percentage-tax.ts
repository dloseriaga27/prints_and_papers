import { Prisma } from "@/generated/prisma/client";
import {
  formatPeso,
  formatUnits,
  parseDecimal,
  roundMoney,
  type DecimalInput,
} from "@/lib/money";

import { TaxError } from "./errors";
import { formatDate, type PeriodBounds } from "./periods";

/**
 * Percentage tax on gross sales (NIRC Sec. 116), filed quarterly on BIR Form
 * 2551Q.
 *
 * Pure: the caller supplies the period's gross sales and the rate that was in
 * force for that period. Nothing here reads the database or assumes a rate —
 * the rate is effective-dated because it has changed (3%, then 1% from July 2020
 * to June 2023, then 3% again), and a 2022 report must still reproduce.
 *
 * This is the seller's own tax. It is not added to any invoice — see
 * `resolveLineTax`.
 */

const HUNDRED = new Prisma.Decimal(100);

export type PercentageTaxComputation = {
  grossSales: Prisma.Decimal;
  /** Percent, e.g. `3` for 3%. */
  rate: Prisma.Decimal;
  taxDue: Prisma.Decimal;
  /** Human-readable derivation, for the report and the audit trail. */
  steps: string[];
};

export function computePercentageTax(
  grossSales: DecimalInput,
  ratePercent: DecimalInput,
  period?: PeriodBounds,
): PercentageTaxComputation {
  const gross = parseDecimal(grossSales);

  if (gross === null) {
    throw new TaxError(
      "NEGATIVE_GROSS_SALES",
      "Gross sales must be a finite number.",
      "grossSales",
    );
  }

  // Net-of-returns gross sales can be zero, but never negative — a negative
  // figure means the sales aggregation is wrong, and silently taxing it would
  // produce a negative liability.
  if (gross.isNegative()) {
    throw new TaxError(
      "NEGATIVE_GROSS_SALES",
      `Gross sales cannot be negative (got ${formatPeso(gross)}).`,
      "grossSales",
    );
  }

  const rate = parseDecimal(ratePercent);

  if (rate === null || rate.isNegative() || rate.gt(HUNDRED)) {
    throw new TaxError(
      "INVALID_RATE",
      "The percentage tax rate must be between 0 and 100.",
      "ratePercent",
    );
  }

  const taxDue = roundMoney(gross.mul(rate).div(HUNDRED));

  const steps: string[] = [];

  if (period !== undefined) {
    steps.push(
      `Period ${formatDate(period.startDate)} to ${formatDate(period.endDate)}`,
    );
  }

  steps.push(`Gross sales = ${formatPeso(gross)}`);
  steps.push(
    `${formatPeso(gross)} x ${formatUnits(rate)}% = ${formatPeso(taxDue)}`,
  );

  return { grossSales: gross, rate, taxDue, steps };
}

/**
 * Whether percentage tax is owed at all under a configuration.
 *
 * Two ways it is not:
 *   - the business is VAT-registered, so it files VAT instead;
 *   - the business elected the 8% income tax on gross sales, which is *in lieu
 *     of* both the graduated income tax and the percentage tax. A business on
 *     the 8% option files no 2551Q, so a report must not compute one.
 */
export function percentageTaxApplies(configuration: {
  registrationType: string;
  incomeTaxRegime: string | null;
}): boolean {
  if (configuration.registrationType !== "NON_VAT_PERCENTAGE") {
    return false;
  }

  return configuration.incomeTaxRegime !== "EIGHT_PERCENT_GROSS";
}
