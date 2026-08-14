import "server-only";

import type { Db } from "@/lib/db/client-type";
import { requireTaxConfigurationAt } from "@/lib/tax/config";

import { requiresAuthorisedRange } from "./authorisation";
import { issueDocumentNumber, type IssuedDocumentNumber } from "./numbering";

/**
 * Issues an invoice number under whatever regime is configured for that date.
 *
 * The business uses BIR-printed booklets, so this refuses to produce a number
 * until the Authority to Print serial range is recorded — the number on the
 * customer's paper copy is the authoritative one, and inventing a different one
 * would put the books out of step with the booklet.
 *
 * Call inside the transaction that creates the invoice.
 */
export async function issueInvoiceNumber(
  db: Db,
  at: Date,
): Promise<IssuedDocumentNumber> {
  const configuration = await requireTaxConfigurationAt(at);

  return issueDocumentNumber(db, "SALES_INVOICE", {
    requireAuthorisedRange: requiresAuthorisedRange(
      configuration.invoiceAuthorisation,
    ),
  });
}
