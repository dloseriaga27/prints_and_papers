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
 * [business] 2026-08-16: issue **Acknowledgement Receipts** for now, and switch
 * to BIR sales invoices once the business is registered to issue them.
 *
 * [verified] An acknowledgement receipt is a *supplementary* document under
 * RR 7-2024 / RMC 77-2024 — it is not the BIR primary sales document and a
 * buyer cannot claim input tax against it. The system therefore numbers it
 * itself (no Authority to Print applies) and marks it as supplementary
 * wherever it appears. See BIR_REQUIREMENTS.md.
 *
 * This is a *starting* value. Switching goes through Settings →
 * *Document issued to customers*, which supersedes the configuration from the
 * chosen date rather than editing it, so past periods keep the document that
 * was genuinely issued then.
 */
export const SALES_DOCUMENT = "ACKNOWLEDGEMENT_RECEIPT" as const;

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
  // [business] What the shop issues today. Nothing external authorises these
  // serials, so the system generates them — which is exactly why an
  // acknowledgement receipt is not, and must never be printed as, an invoice.
  { documentType: "ACKNOWLEDGEMENT_RECEIPT", prefix: "AR-", padding: 6 },
  { documentType: "QUOTE", prefix: "Q-", padding: 6 },
  { documentType: "ORDER", prefix: "SO-", padding: 6 },
  { documentType: "PAYMENT_RECEIPT", prefix: "PR-", padding: 6 },
  { documentType: "PURCHASE_ORDER", prefix: "PO-", padding: 6 },
  { documentType: "CREDIT_NOTE", prefix: "CN-", padding: 6 },
  // Money out. Their own series, so a refund is never mistaken for a sale and
  // an expense is never mistaken for either.
  { documentType: "REFUND", prefix: "RF-", padding: 6 },
  { documentType: "EXPENSE", prefix: "EXP-", padding: 6 },
  // Not documents, but customer and supplier codes need the same collision-free
  // allocator.
  { documentType: "CUSTOMER", prefix: "C-", padding: 5 },
  { documentType: "SUPPLIER", prefix: "S-", padding: 5 },
] as const;

/** Year whose tax periods are seeded. */
export const SEED_PERIOD_YEAR = 2026;

/**
 * The customer a counter sale is recorded against when nobody gives a name.
 *
 * Seeded rather than created per sale: every sale needs a customer for its
 * document, and a throwaway customer row per walk-in would fill the customer
 * list with noise. One shared record keeps the list usable and still lets a
 * named customer be chosen whenever there is one.
 */
export const WALK_IN_CUSTOMER = {
  companyName: "Walk-in customer",
  type: "WALK_IN",
} as const;

/**
 * Default catalogue categories (PROJECT_SPEC.md §7).
 *
 * A starting point, not policy — categories are editable, and the seed never
 * overwrites one that has been renamed.
 */
export const DEFAULT_CATEGORIES = [
  { name: "Large Format Printing", slug: "large-format-printing", sortOrder: 10 },
  { name: "Digital Printing", slug: "digital-printing", sortOrder: 20 },
  { name: "Apparel", slug: "apparel", sortOrder: 30 },
  { name: "Promotional Products", slug: "promotional-products", sortOrder: 40 },
  { name: "Stationery", slug: "stationery", sortOrder: 50 },
  { name: "Photo Services", slug: "photo-services", sortOrder: 60 },
  { name: "Finishing", slug: "finishing", sortOrder: 70 },
  { name: "Other", slug: "other", sortOrder: 999 },
] as const;

/**
 * Starter materials for a print shop.
 *
 * Costs are placeholders — the shop's real buying prices replace them. Note
 * there is no quantity here: the seed creates the material only, because stock
 * exists solely as ledger movements and inventing an opening balance would put
 * a number on the shelf that nobody counted.
 */
export const DEFAULT_MATERIALS = [
  {
    sku: "TARP-FRONTLIT",
    name: "Frontlit tarpaulin",
    category: "Large format",
    unit: "SQUARE_FOOT",
    costPerUnit: "12.00",
    reorderLevel: "200",
    description: "Roll stock for outdoor tarpaulin printing.",
  },
  {
    sku: "STICKER-VINYL",
    name: "Vinyl sticker roll",
    category: "Large format",
    unit: "SQUARE_FOOT",
    costPerUnit: "18.00",
    reorderLevel: "100",
    description: "White adhesive vinyl for cut and printed stickers.",
  },
  {
    sku: "PAPER-A4-SUB80",
    name: "A4 bond paper (sub 20)",
    category: "Paper",
    unit: "SHEET",
    costPerUnit: "0.55",
    reorderLevel: "1000",
    description: "General office and document printing.",
  },
  {
    sku: "PAPER-A4-GLOSS",
    name: "A4 glossy photo paper",
    category: "Paper",
    unit: "SHEET",
    costPerUnit: "6.50",
    reorderLevel: "200",
    description: "Photo printing and premium flyers.",
  },
  {
    sku: "INK-CYAN",
    name: "Eco-solvent ink — cyan",
    category: "Ink",
    unit: "LITER",
    costPerUnit: "1850.00",
    reorderLevel: "2",
    description: "Large-format printer ink.",
  },
  {
    sku: "INK-MAGENTA",
    name: "Eco-solvent ink — magenta",
    category: "Ink",
    unit: "LITER",
    costPerUnit: "1850.00",
    reorderLevel: "2",
    description: "Large-format printer ink.",
  },
  {
    sku: "INK-YELLOW",
    name: "Eco-solvent ink — yellow",
    category: "Ink",
    unit: "LITER",
    costPerUnit: "1850.00",
    reorderLevel: "2",
    description: "Large-format printer ink.",
  },
  {
    sku: "INK-BLACK",
    name: "Eco-solvent ink — black",
    category: "Ink",
    unit: "LITER",
    costPerUnit: "1850.00",
    reorderLevel: "2",
    description: "Large-format printer ink.",
  },
  {
    sku: "SHIRT-COTTON-WHITE",
    name: "Cotton shirt — white",
    category: "Apparel",
    unit: "PIECE",
    costPerUnit: "135.00",
    reorderLevel: "24",
    description: "Blank shirt for DTF and heat-transfer printing.",
  },
  {
    sku: "MUG-WHITE-11OZ",
    name: "Sublimation mug — 11oz white",
    category: "Promotional",
    unit: "PIECE",
    costPerUnit: "78.00",
    reorderLevel: "12",
    description: "Blank mug for sublimation printing.",
  },
  {
    sku: "LAM-FILM-GLOSS",
    name: "Gloss lamination film",
    category: "Finishing",
    unit: "SQUARE_METER",
    costPerUnit: "42.00",
    reorderLevel: "20",
    description: "Thermal lamination film for finishing.",
  },
  {
    sku: "EYELET-12MM",
    name: "Tarpaulin eyelet — 12mm",
    category: "Finishing",
    unit: "PIECE",
    costPerUnit: "1.20",
    reorderLevel: "500",
    description: "Metal eyelets punched into tarpaulin edges.",
  },
] as const;
