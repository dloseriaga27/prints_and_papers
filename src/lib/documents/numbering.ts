import "server-only";

import type { DocumentType } from "@/generated/prisma/enums";
import type { Db } from "@/lib/db/client-type";

import { formatDocumentNumber } from "./format";

/**
 * Server-side, concurrency-safe document numbering (CLAUDE.md — "Document
 * numbers must be generated server-side and concurrency-safe").
 *
 * The number is taken with a single atomic `UPDATE ... SET next_number =
 * next_number + 1 ... RETURNING`, which Prisma's `increment` compiles to. There
 * is no read-then-write window, so two concurrent sales cannot take the same
 * invoice number: the second waits on the first's row lock.
 *
 * Call this INSIDE the transaction that creates the document. Two consequences,
 * both wanted:
 *   - a rolled-back sale returns its number, so the series has no gap — and a
 *     gap in an invoice series is something a BIR examiner asks about;
 *   - concurrent sales serialise on this one row for the rest of the
 *     transaction. Correct numbering is worth more than the concurrency.
 */

export const DOCUMENT_NUMBER_ERROR_CODES = [
  "SEQUENCE_NOT_CONFIGURED",
  "SEQUENCE_EXHAUSTED",
  "SEQUENCE_MISCONFIGURED",
  "AUTHORISED_RANGE_REQUIRED",
] as const;

export type DocumentNumberErrorCode =
  (typeof DOCUMENT_NUMBER_ERROR_CODES)[number];

export class DocumentNumberError extends Error {
  readonly code: DocumentNumberErrorCode;
  readonly documentType: DocumentType;

  constructor(
    code: DocumentNumberErrorCode,
    documentType: DocumentType,
    message: string,
  ) {
    super(message);
    this.name = "DocumentNumberError";
    this.code = code;
    this.documentType = documentType;
  }
}

export type IssuedDocumentNumber = {
  documentType: DocumentType;
  /** The numeric part actually consumed. */
  value: number;
  /** Prefixed and zero-padded, e.g. `INV-000042`. */
  formatted: string;
};

export type IssueOptions = {
  /**
   * Refuse to issue unless an authorised serial range is recorded.
   *
   * Set for documents whose serials are pre-printed under an Authority to Print
   * — see `requiresAuthorisedRange`. Without it the system would generate a
   * number that does not exist on the paper booklet.
   */
  requireAuthorisedRange?: boolean;
};

export async function issueDocumentNumber(
  db: Db,
  documentType: DocumentType,
  options: IssueOptions = {},
): Promise<IssuedDocumentNumber> {
  let sequence;

  try {
    sequence = await db.documentSequence.update({
      where: { documentType },
      data: { nextNumber: { increment: 1 } },
      select: {
        prefix: true,
        padding: true,
        nextNumber: true,
        rangeStart: true,
        rangeEnd: true,
        atpNumber: true,
      },
    });
  } catch (error) {
    // P2025 — "record not found". Prisma's error classes are not imported here
    // to keep this module independent of the client's export surface.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: unknown }).code === "P2025"
    ) {
      throw new DocumentNumberError(
        "SEQUENCE_NOT_CONFIGURED",
        documentType,
        `No document sequence is configured for ${documentType}.`,
      );
    }

    throw error;
  }

  // `increment` returns the row after the update, so the value consumed is one
  // less than the new next.
  const value = sequence.nextNumber - 1;

  // Pre-printed serials: the number must come from the authorised booklet, not
  // from this counter. Failing here rolls the transaction back, so nothing is
  // issued and no number is burned.
  if (
    options.requireAuthorisedRange === true &&
    (sequence.rangeStart === null || sequence.rangeEnd === null)
  ) {
    throw new DocumentNumberError(
      "AUTHORISED_RANGE_REQUIRED",
      documentType,
      `${documentType} serials are pre-printed under an Authority to Print. Record the ATP number and its serial range in Settings before issuing one.`,
    );
  }

  if (sequence.rangeStart !== null && value < sequence.rangeStart) {
    throw new DocumentNumberError(
      "SEQUENCE_MISCONFIGURED",
      documentType,
      `The ${documentType} sequence is at ${value}, below its authorised range start ${sequence.rangeStart}.`,
    );
  }

  // A BIR Authority to Print covers a specific serial range. Running past it
  // means issuing an unauthorised serial, so the transaction must fail — and
  // because this runs inside it, the number is released.
  if (sequence.rangeEnd !== null && value > sequence.rangeEnd) {
    const atp =
      sequence.atpNumber === null ? "" : ` (ATP ${sequence.atpNumber})`;

    throw new DocumentNumberError(
      "SEQUENCE_EXHAUSTED",
      documentType,
      `The authorised ${documentType} range ends at ${sequence.rangeEnd}${atp}. A new range or booklet is required before issuing another.`,
    );
  }

  return {
    documentType,
    value,
    formatted: formatDocumentNumber(sequence.prefix, sequence.padding, value),
  };
}

/** Numbers remaining in the authorised range, or `null` when unbounded. */
export async function remainingInRange(
  db: Db,
  documentType: DocumentType,
): Promise<number | null> {
  const sequence = await db.documentSequence.findUnique({
    where: { documentType },
    select: { nextNumber: true, rangeEnd: true },
  });

  if (sequence === null) {
    throw new DocumentNumberError(
      "SEQUENCE_NOT_CONFIGURED",
      documentType,
      `No document sequence is configured for ${documentType}.`,
    );
  }

  if (sequence.rangeEnd === null) {
    return null;
  }

  return Math.max(0, sequence.rangeEnd - sequence.nextNumber + 1);
}
