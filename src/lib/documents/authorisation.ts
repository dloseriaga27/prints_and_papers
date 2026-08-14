import type { InvoiceAuthorisation } from "@/generated/prisma/enums";

/**
 * Whether a sales document's serial numbers are pre-printed by an accredited
 * printer under a BIR Authority to Print.
 *
 * This is the rule that stops the system inventing an invoice number. With
 * BIR-printed booklets or loose-leaf, the serials already exist on paper and are
 * authorised in a specific range — the software records and consumes them. If it
 * generated its own, the number on the customer's copy would not match the
 * number in the books.
 *
 * A CAS or POS permit is the opposite case: the system is itself the authorised
 * issuer and generates the series.
 */
export function requiresAuthorisedRange(
  authorisation: InvoiceAuthorisation | null,
): boolean {
  return authorisation === "MANUAL_ATP" || authorisation === "LOOSE_LEAF";
}

/**
 * `true` when the system is the authorised issuer and may generate numbers.
 *
 * Deliberately not the negation of the above: an unset authorisation is neither.
 * Nothing may be issued until the regime is known.
 */
export function generatesOwnSeries(
  authorisation: InvoiceAuthorisation | null,
): boolean {
  return authorisation === "CAS" || authorisation === "POS";
}
