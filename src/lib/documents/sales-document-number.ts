import "server-only";

import type { Db } from "@/lib/db/client-type";
import { requireTaxConfigurationAt } from "@/lib/tax/config";

import { needsAuthorisedRange, sequenceFor } from "./sales-document";
import { issueDocumentNumber, type IssuedDocumentNumber } from "./numbering";

/**
 * Issues a number for whatever sales document the business issues on that date.
 *
 * The document type is read from the configuration in force *for that date*,
 * not from today's, so a re-issued or corrected record from a past period draws
 * from the series that was genuinely in use then.
 *
 * A Sales Invoice under BIR-printed booklets still refuses to produce a number
 * until the Authority to Print serial range is recorded — the number on the
 * customer's paper copy is the authoritative one, and inventing a different one
 * would put the books out of step with the booklet. An Acknowledgement Receipt
 * has no such authorisation behind it, so the system numbers it itself.
 *
 * Call inside the transaction that creates the document.
 */
export async function issueSalesDocumentNumber(
  db: Db,
  at: Date,
): Promise<IssuedDocumentNumber> {
  const configuration = await requireTaxConfigurationAt(at);

  // Absent configuration falls back to the primary document rather than the
  // supplementary one: refusing to issue is the safe failure, quietly handing
  // out acknowledgement receipts is not.
  const document = configuration.salesDocument ?? "SALES_INVOICE";

  return issueDocumentNumber(db, sequenceFor(document), {
    requireAuthorisedRange: needsAuthorisedRange(
      document,
      configuration.invoiceAuthorisation,
    ),
  });
}
