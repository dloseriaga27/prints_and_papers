import type {
  DocumentType,
  InvoiceAuthorisation,
  SalesDocumentType,
} from "@/generated/prisma/enums";

import { requiresAuthorisedRange } from "./authorisation";

/**
 * Which document the shop hands a customer, and what follows from that.
 *
 * Pure and free of runtime imports — the enum imports are type-only and erased
 * at build — so this is safe to import from a client component.
 *
 * **The distinction is not cosmetic.** Under RR 7-2024 the Sales Invoice is the
 * BIR primary sales document. An Acknowledgement Receipt is a *supplementary*
 * document: it evidences that money changed hands, it is not a substitute for
 * an invoice, and a buyer cannot use it to claim input tax. The system must
 * therefore never print one as though it were an invoice, and must keep saying
 * so wherever the choice is visible.
 */

export const SALES_DOCUMENT_LABELS: Record<SalesDocumentType, string> = {
  SALES_INVOICE: "Sales Invoice",
  ACKNOWLEDGEMENT_RECEIPT: "Acknowledgement Receipt",
};

/** Short explanation of each option, for the settings screen. */
export const SALES_DOCUMENT_DESCRIPTIONS: Record<SalesDocumentType, string> = {
  SALES_INVOICE:
    "The BIR primary sales document. Requires a registered series — an Authority to Print booklet range, or a CAS/POS permit.",
  ACKNOWLEDGEMENT_RECEIPT:
    "A supplementary document only. It records that payment was received, but it is not a BIR sales invoice and a buyer cannot claim input tax against it.",
};

/** The numbering series each sales document draws from. */
const SEQUENCE: Record<SalesDocumentType, DocumentType> = {
  SALES_INVOICE: "SALES_INVOICE",
  ACKNOWLEDGEMENT_RECEIPT: "ACKNOWLEDGEMENT_RECEIPT",
};

export function sequenceFor(document: SalesDocumentType): DocumentType {
  return SEQUENCE[document];
}

/**
 * `true` when the document is supplementary rather than the primary sales
 * document.
 *
 * Anything that prints, exports or reports on a supplementary document has to
 * mark it as one (RR 7-2024, RMC 77-2024), which is why this is a rule and not
 * a comparison scattered through the UI.
 */
export function isSupplementary(document: SalesDocumentType): boolean {
  return document !== "SALES_INVOICE";
}

/**
 * Whether issuing this document needs a recorded authorised serial range.
 *
 * Only the Sales Invoice does, and only under a regime whose serials are
 * pre-printed. An acknowledgement receipt has no Authority to Print behind it,
 * so the system numbers it itself — that is precisely what makes it usable
 * today and precisely why it is not an invoice.
 */
export function needsAuthorisedRange(
  document: SalesDocumentType,
  authorisation: InvoiceAuthorisation | null,
): boolean {
  return document === "SALES_INVOICE" && requiresAuthorisedRange(authorisation);
}

/**
 * `true` when the configured document cannot actually be issued yet.
 *
 * The blocked case is narrow on purpose: a Sales Invoice under pre-printed
 * serials with no range recorded. Issuing an acknowledgement receipt is never
 * blocked, because nothing external authorises its numbers.
 */
export function isIssuingBlocked(
  document: SalesDocumentType,
  authorisation: InvoiceAuthorisation | null,
  range: { rangeStart: number | null; rangeEnd: number | null } | null,
): boolean {
  if (!needsAuthorisedRange(document, authorisation)) {
    return false;
  }

  return (
    range === null || range.rangeStart === null || range.rangeEnd === null
  );
}
