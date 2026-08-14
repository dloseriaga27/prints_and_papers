/**
 * Confirmed registration facts, used to seed the initial configuration.
 *
 * Provenance matters here, so each value is marked:
 *   [business]  — confirmed by the business owner on 2026-08-13.
 *   [verified]  — checked against published BIR rules on 2026-08-13; see
 *                 BIR_REQUIREMENTS.md for the sources.
 *   [assumed]   — a stated assumption, still to be confirmed. Anything marked
 *                 this way must be reviewed before the first real filing.
 *
 * These are *starting values* only. Once seeded, the database is authoritative
 * and changes go through Settings, which supersedes rather than edits so past
 * periods stay reproducible.
 */

/** [business] Non-VAT, paying the 3% percentage tax on gross sales. */
export const REGISTRATION_TYPE = "NON_VAT_PERCENTAGE" as const;

/** [business] Registered name and trade name. */
export const REGISTERED_NAME = "Prints and Papers By Kris";
export const TRADE_NAME = "P&P by K";

/** [business] TIN 669-891-847-00000. */
export const TIN = "669-891-847";
export const TIN_BRANCH_CODE = "00000";

/**
 * [business] Registered address: P2 Bañadero, Daraga, Albay.
 *
 * [assumed] "P2" is read as the purok and kept verbatim; "Bañadero" is the
 * barangay. Rendered on an invoice this reads
 * "P2, Bañadero, Daraga, Albay". Correct it in Settings if the split is wrong.
 * [assumed] No postal code supplied — left blank rather than guessed.
 */
export const ADDRESS_LINE1 = "P2";
export const BARANGAY = "Bañadero";
export const CITY = "Daraga";
export const PROVINCE = "Albay";

/**
 * [business] Invoices are BIR-printed booklets, so serials are pre-printed by
 * an accredited printer under an Authority to Print.
 *
 * The consequence is enforced in code: the system must NOT invent an invoice
 * number. Until the ATP number and its serial range are recorded against the
 * SALES_INVOICE sequence, issuing an invoice number fails loudly.
 */
export const INVOICE_AUTHORISATION = "MANUAL_ATP" as const;

/**
 * [business] Files quarterly and annually.
 * [assumed] A calendar accounting period — quarters are Jan-Mar, Apr-Jun,
 * Jul-Sep, Oct-Dec. Confirm before the first filing.
 */
export const ACCOUNTING_PERIOD = "CALENDAR" as const;
export const FISCAL_YEAR_START_MONTH = 1;

/**
 * [verified] RR 7-2024 requires a non-VAT invoice to carry this notice in bold
 * on its face. Stored as configuration because the wording is a regulatory
 * detail, not a constant of the domain.
 */
export const NON_VAT_INVOICE_NOTICE =
  "THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX";

/**
 * [verified] A non-VAT seller must issue an invoice when a single transaction
 * exceeds this amount, on request at any amount, or once accumulated smaller
 * sales pass it (RR 7-2024 / RMC 77-2024).
 */
export const INVOICE_THRESHOLD = "500.00";

/**
 * [assumed] The configuration is seeded as effective from the start of the
 * current calendar year so this year's periods resolve. Replace with the actual
 * BIR registration date — a period before this date will correctly refuse to
 * resolve a configuration rather than guess one.
 */
export const CONFIGURATION_EFFECTIVE_FROM = "2026-01-01";

/**
 * [verified] Percentage tax history under NIRC Sec. 116. The rate was cut to 1%
 * by the CREATE Act for 1 July 2020 to 30 June 2023 and reverted to 3% on
 * 1 July 2023. Both rows are seeded so a report for an earlier period is
 * computed with the rate that applied then.
 *
 * Ranges are half-open: `to` is the first day NOT covered.
 */
export const PERCENTAGE_TAX_RATES = [
  {
    rate: "1.0000",
    from: "2020-07-01",
    to: "2023-07-01",
    legalBasis: "NIRC Sec. 116, as amended by RA 11534 (CREATE)",
  },
  {
    rate: "3.0000",
    from: "2023-07-01",
    to: null,
    legalBasis: "NIRC Sec. 116",
  },
] as const;

/** Document number series. A prefix keeps types distinguishable at a glance. */
export const DOCUMENT_SEQUENCES = [
  // [business] Invoices come from BIR-printed booklets. No prefix and no range
  // yet — the ATP number and authorised serial range are still needed, and
  // until they are recorded no invoice number can be issued.
  { documentType: "SALES_INVOICE", prefix: "", padding: 6 },
  { documentType: "QUOTE", prefix: "Q-", padding: 6 },
  { documentType: "ORDER", prefix: "SO-", padding: 6 },
  { documentType: "PAYMENT_RECEIPT", prefix: "PR-", padding: 6 },
  { documentType: "PURCHASE_ORDER", prefix: "PO-", padding: 6 },
  { documentType: "CREDIT_NOTE", prefix: "CN-", padding: 6 },
] as const;

/** Year whose tax periods are seeded. */
export const SEED_PERIOD_YEAR = 2026;
