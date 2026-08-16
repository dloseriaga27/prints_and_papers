import { Prisma } from "@/generated/prisma/client";
import { parseDecimal, roundMoney, sumMoney, type DecimalInput } from "@/lib/money";
import { computePercentageTax } from "@/lib/tax/percentage-tax";
import { TaxError } from "@/lib/tax/errors";
import type { PeriodBounds } from "@/lib/tax/periods";

/**
 * A worksheet for BIR Form 2551Q — Quarterly Percentage Tax Return.
 *
 * **This is not a filing system.** It produces the figures a 2551Q asks for so
 * they can be checked and keyed into eBIRForms or given to an accountant. The
 * application does not transmit anything to the BIR and must not claim to
 * (CLAUDE.md — "Tax / BIR").
 *
 * Pure: the caller supplies the period's gross sales, the rate in force for
 * that period and any credits. Nothing here reads the database or assumes a
 * rate.
 *
 * Line names and the ATC follow the published guidance for the form — see
 * BIR_REQUIREMENTS.md for the sources and the date they were checked. Re-check
 * them against the BIR issuance before the first real filing.
 */

/** Alphanumeric Tax Code for percentage tax under NIRC Sec. 116. */
export const ATC_SECTION_116 = "PT 010";

export type ReturnCredits = {
  /** Percentage tax already withheld by a withholding agent (BIR Form 2307). */
  creditableWithheld?: DecimalInput;
  /** Prior overpayment being carried forward. */
  taxCreditCertificate?: DecimalInput;
};

export type ReturnPenalties = {
  surcharge?: DecimalInput;
  interest?: DecimalInput;
  compromise?: DecimalInput;
};

export type Return2551Q = {
  atc: string;
  /** Line: Taxable Amount. */
  taxableAmount: Prisma.Decimal;
  /** Line: Tax Rate, as a percentage. */
  taxRate: Prisma.Decimal;
  /** Line: Tax Due. */
  taxDue: Prisma.Decimal;
  /** Line: Less — Creditable Percentage Tax Withheld per BIR Form 2307. */
  creditableWithheld: Prisma.Decimal;
  /** Line: Less — Tax Credit/Certificate. */
  taxCreditCertificate: Prisma.Decimal;
  totalCredits: Prisma.Decimal;
  /** Line: Tax Still Payable / (Overpayment). Negative means overpaid. */
  taxStillPayable: Prisma.Decimal;
  surcharge: Prisma.Decimal;
  interest: Prisma.Decimal;
  compromise: Prisma.Decimal;
  totalPenalties: Prisma.Decimal;
  /** Line: Total Amount Payable / (Overpayment). */
  totalAmountPayable: Prisma.Decimal;
  /** Human-readable derivation, for the screen and any audit record. */
  steps: string[];
};

const ZERO = new Prisma.Decimal(0);

/** Parses an optional money input, refusing a negative one. */
function credit(value: DecimalInput | undefined, field: string): Prisma.Decimal {
  if (value === undefined) {
    return ZERO;
  }

  const parsed = parseDecimal(value);

  if (parsed === null) {
    throw new TaxError("INVALID_RATE", `${field} must be a number.`, field);
  }

  if (parsed.isNegative()) {
    // A negative credit is an amount owed dressed up as a credit, and it would
    // quietly increase the liability without appearing on any line.
    throw new TaxError("INVALID_RATE", `${field} cannot be negative.`, field);
  }

  return roundMoney(parsed);
}

/**
 * Works the return down from gross sales to the amount payable.
 *
 * The order is the form's own: tax due, less credits, then penalties on top.
 * Credits reduce what is payable; penalties add to it. An overpayment is
 * reported as a negative rather than clamped to zero, because the form has a
 * line for it and hiding it would lose a real asset.
 */
export function compute2551Q(
  grossSales: DecimalInput,
  ratePercent: DecimalInput,
  period?: PeriodBounds,
  credits: ReturnCredits = {},
  penalties: ReturnPenalties = {},
): Return2551Q {
  const computation = computePercentageTax(grossSales, ratePercent, period);

  const creditableWithheld = credit(
    credits.creditableWithheld,
    "creditableWithheld",
  );
  const taxCreditCertificate = credit(
    credits.taxCreditCertificate,
    "taxCreditCertificate",
  );
  const totalCredits = creditableWithheld.plus(taxCreditCertificate);

  const surcharge = credit(penalties.surcharge, "surcharge");
  const interest = credit(penalties.interest, "interest");
  const compromise = credit(penalties.compromise, "compromise");
  const totalPenalties = sumMoney([surcharge, interest, compromise]);

  const taxStillPayable = computation.taxDue.minus(totalCredits);
  const totalAmountPayable = taxStillPayable.plus(totalPenalties);

  const steps = [...computation.steps];

  if (!totalCredits.isZero()) {
    steps.push(
      `Less credits ${totalCredits.toFixed(2)} = ${taxStillPayable.toFixed(2)} still payable`,
    );
  }

  if (!totalPenalties.isZero()) {
    steps.push(
      `Plus penalties ${totalPenalties.toFixed(2)} = ${totalAmountPayable.toFixed(2)} payable`,
    );
  }

  return {
    atc: ATC_SECTION_116,
    taxableAmount: computation.grossSales,
    taxRate: computation.rate,
    taxDue: computation.taxDue,
    creditableWithheld,
    taxCreditCertificate,
    totalCredits,
    taxStillPayable,
    surcharge,
    interest,
    compromise,
    totalPenalties,
    totalAmountPayable,
    steps,
  };
}

/**
 * What stops a return being produced at all.
 *
 * Returned as a list rather than thrown, because the screen shows every one of
 * them together — a user who fixes one and discovers another is worse served
 * than one who sees all of them at once.
 */
export type FilingBlocker = {
  code:
    | "NO_CONFIGURATION"
    | "NOT_PERCENTAGE_TAX"
    | "EIGHT_PERCENT_ELECTED"
    | "REGIME_UNKNOWN"
    | "NO_RATE"
    | "NO_PROFILE"
    | "NO_TIN"
    | "NO_RDO";
  severity: "blocking" | "warning";
  message: string;
};

export function findBlockers(input: {
  configuration: {
    registrationType: string;
    incomeTaxRegime: string | null;
  } | null;
  ratePercent: DecimalInput | null;
  profile: { tin: string | null; rdoCode: string | null } | null;
}): FilingBlocker[] {
  const blockers: FilingBlocker[] = [];

  if (input.configuration === null) {
    blockers.push({
      code: "NO_CONFIGURATION",
      severity: "blocking",
      message:
        "No tax configuration is in force for this period, so nothing can be computed for it.",
    });

    return blockers;
  }

  if (input.configuration.registrationType === "VAT") {
    blockers.push({
      code: "NOT_PERCENTAGE_TAX",
      severity: "blocking",
      message:
        "This business is VAT-registered for this period, so it files VAT returns rather than 2551Q.",
    });
  }

  if (input.configuration.incomeTaxRegime === "EIGHT_PERCENT_GROSS") {
    // The 8% option is in lieu of both the graduated income tax and the
    // percentage tax, so a 2551Q is not filed at all.
    blockers.push({
      code: "EIGHT_PERCENT_ELECTED",
      severity: "blocking",
      message:
        "The 8% income tax option is elected, which replaces percentage tax. No 2551Q is filed.",
    });
  }

  if (input.configuration.incomeTaxRegime === null) {
    blockers.push({
      code: "REGIME_UNKNOWN",
      severity: "warning",
      message:
        "The income tax regime is not recorded. These figures assume the graduated rates; electing the 8% option instead would mean no 2551Q is due at all.",
    });
  }

  if (input.ratePercent === null) {
    blockers.push({
      code: "NO_RATE",
      severity: "blocking",
      message:
        "No percentage tax rate is in force for this period. Record one in Settings before relying on these figures.",
    });
  }

  if (input.profile === null) {
    blockers.push({
      code: "NO_PROFILE",
      severity: "blocking",
      message: "The business profile is not set up, so the return has no header.",
    });

    return blockers;
  }

  if (input.profile.tin === null || input.profile.tin === "") {
    blockers.push({
      code: "NO_TIN",
      severity: "blocking",
      message: "The business TIN is missing, and every return is filed under it.",
    });
  }

  if (input.profile.rdoCode === null || input.profile.rdoCode === "") {
    blockers.push({
      code: "NO_RDO",
      severity: "warning",
      message:
        "The RDO code is not recorded. The return asks for it, but the figures below do not depend on it.",
    });
  }

  return blockers;
}
