import { describe, expect, it } from "vitest";

import { SalesDocumentType } from "@/generated/prisma/enums";
import { SALES_DOCUMENT_TYPES } from "@/validations/business";

import {
  isIssuingBlocked,
  isSupplementary,
  needsAuthorisedRange,
  SALES_DOCUMENT_DESCRIPTIONS,
  SALES_DOCUMENT_LABELS,
  sequenceFor,
} from "./sales-document";

/**
 * The rule under test is a compliance rule, not a preference: an
 * acknowledgement receipt is a supplementary document under RR 7-2024, and the
 * system must never treat one as the BIR primary sales document.
 */

const RANGE = { rangeStart: 1, rangeEnd: 500 };
const NO_RANGE = { rangeStart: null, rangeEnd: null };

describe("isSupplementary", () => {
  it("is false only for the sales invoice", () => {
    expect(isSupplementary("SALES_INVOICE")).toBe(false);
    expect(isSupplementary("ACKNOWLEDGEMENT_RECEIPT")).toBe(true);
  });
});

describe("sequenceFor", () => {
  it("draws each document from its own series", () => {
    expect(sequenceFor("SALES_INVOICE")).toBe("SALES_INVOICE");
    expect(sequenceFor("ACKNOWLEDGEMENT_RECEIPT")).toBe(
      "ACKNOWLEDGEMENT_RECEIPT",
    );
  });

  it("never numbers a supplementary document from the invoice series", () => {
    // Sharing the series would burn authorised invoice serials on documents
    // that are not invoices, leaving gaps an examiner would ask about.
    expect(sequenceFor("ACKNOWLEDGEMENT_RECEIPT")).not.toBe("SALES_INVOICE");
  });
});

describe("needsAuthorisedRange", () => {
  it("requires a range for a pre-printed sales invoice", () => {
    expect(needsAuthorisedRange("SALES_INVOICE", "MANUAL_ATP")).toBe(true);
    expect(needsAuthorisedRange("SALES_INVOICE", "LOOSE_LEAF")).toBe(true);
  });

  it("does not, when the system is the authorised issuer", () => {
    expect(needsAuthorisedRange("SALES_INVOICE", "CAS")).toBe(false);
    expect(needsAuthorisedRange("SALES_INVOICE", "POS")).toBe(false);
  });

  it("never requires one for an acknowledgement receipt", () => {
    // Nothing external authorises these serials — which is exactly why the
    // document is usable today, and exactly why it is not an invoice.
    for (const authorisation of ["MANUAL_ATP", "LOOSE_LEAF", "CAS", "POS", null] as const) {
      expect(needsAuthorisedRange("ACKNOWLEDGEMENT_RECEIPT", authorisation)).toBe(
        false,
      );
    }
  });

  it("does not require one when the regime is unknown", () => {
    expect(needsAuthorisedRange("SALES_INVOICE", null)).toBe(false);
  });
});

describe("isIssuingBlocked", () => {
  it("blocks a pre-printed invoice with no recorded range", () => {
    expect(isIssuingBlocked("SALES_INVOICE", "MANUAL_ATP", NO_RANGE)).toBe(true);
    expect(isIssuingBlocked("SALES_INVOICE", "MANUAL_ATP", null)).toBe(true);
  });

  it("blocks when only half a range is recorded", () => {
    expect(
      isIssuingBlocked("SALES_INVOICE", "MANUAL_ATP", {
        rangeStart: 1,
        rangeEnd: null,
      }),
    ).toBe(true);
    expect(
      isIssuingBlocked("SALES_INVOICE", "MANUAL_ATP", {
        rangeStart: null,
        rangeEnd: 500,
      }),
    ).toBe(true);
  });

  it("does not block once the range is recorded", () => {
    expect(isIssuingBlocked("SALES_INVOICE", "MANUAL_ATP", RANGE)).toBe(false);
  });

  it("never blocks an acknowledgement receipt", () => {
    expect(
      isIssuingBlocked("ACKNOWLEDGEMENT_RECEIPT", "MANUAL_ATP", NO_RANGE),
    ).toBe(false);
    expect(isIssuingBlocked("ACKNOWLEDGEMENT_RECEIPT", null, null)).toBe(false);
  });
});

describe("labels", () => {
  it("names and explains every document type", () => {
    for (const document of Object.values(SalesDocumentType)) {
      expect(SALES_DOCUMENT_LABELS[document]).toBeTruthy();
      expect(SALES_DOCUMENT_DESCRIPTIONS[document]).toBeTruthy();
    }
  });

  it("says an acknowledgement receipt is not valid for input tax", () => {
    // The wording is load-bearing: it is the only place the person choosing
    // the option is told what they are choosing.
    expect(SALES_DOCUMENT_DESCRIPTIONS.ACKNOWLEDGEMENT_RECEIPT).toMatch(
      /input tax/i,
    );
    expect(SALES_DOCUMENT_DESCRIPTIONS.ACKNOWLEDGEMENT_RECEIPT).toMatch(
      /supplementary/i,
    );
  });

  it("keeps the validation enum in step with the schema enum", () => {
    expect([...SALES_DOCUMENT_TYPES].sort()).toEqual(
      Object.values(SalesDocumentType).sort(),
    );
  });
});
