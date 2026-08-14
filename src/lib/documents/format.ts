/**
 * Document number formatting.
 *
 * Pure and separate from the sequence allocator so the format can be tested
 * without a database, and so a report can render a stored number identically to
 * the way it was issued.
 */

export class DocumentNumberFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentNumberFormatError";
  }
}

/**
 * `formatDocumentNumber("INV-", 6, 42)` → `"INV-000042"`.
 *
 * A number wider than `padding` is NOT truncated — the digits are what identify
 * the document, so it grows instead. Padding is a minimum width.
 */
export function formatDocumentNumber(
  prefix: string,
  padding: number,
  value: number,
): string {
  if (!Number.isInteger(value) || value < 1) {
    throw new DocumentNumberFormatError(
      `A document number must be a positive whole number, got ${value}.`,
    );
  }

  if (!Number.isInteger(padding) || padding < 1 || padding > 12) {
    throw new DocumentNumberFormatError(
      `Padding must be between 1 and 12, got ${padding}.`,
    );
  }

  return `${prefix}${String(value).padStart(padding, "0")}`;
}
