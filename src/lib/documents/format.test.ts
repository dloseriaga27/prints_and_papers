import { describe, expect, it } from "vitest";

import { DocumentNumberFormatError, formatDocumentNumber } from "./format";

describe("formatDocumentNumber", () => {
  it("zero-pads to the configured width", () => {
    expect(formatDocumentNumber("", 6, 1)).toBe("000001");
    expect(formatDocumentNumber("", 6, 123456)).toBe("123456");
  });

  it("applies a prefix", () => {
    expect(formatDocumentNumber("INV-", 6, 42)).toBe("INV-000042");
    expect(formatDocumentNumber("PO-", 4, 7)).toBe("PO-0007");
  });

  it("grows past the padding rather than truncating the number", () => {
    // The digits identify the document; losing one would be worse than an
    // inconsistent width.
    expect(formatDocumentNumber("Q-", 3, 12345)).toBe("Q-12345");
  });

  it("rejects a number that is not a positive whole number", () => {
    expect(() => formatDocumentNumber("", 6, 0)).toThrow(DocumentNumberFormatError);
    expect(() => formatDocumentNumber("", 6, -1)).toThrow(DocumentNumberFormatError);
    expect(() => formatDocumentNumber("", 6, 1.5)).toThrow(DocumentNumberFormatError);
  });

  it("rejects an unusable padding", () => {
    expect(() => formatDocumentNumber("", 0, 1)).toThrow(DocumentNumberFormatError);
    expect(() => formatDocumentNumber("", 13, 1)).toThrow(DocumentNumberFormatError);
  });
});
