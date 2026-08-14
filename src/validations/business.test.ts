import { describe, expect, it } from "vitest";

import {
  businessProfileSchema,
  documentSequenceSchema,
  taxConfigurationSchema,
  taxRateSchema,
} from "./business";

const VALID_PROFILE = {
  registeredName: "Prints and Papers By Kris",
  tradeName: "P&P by K",
  tin: "669-891-847-00000",
  addressLine1: "123 Rizal Street",
  city: "Cebu City",
};

describe("businessProfileSchema", () => {
  it("accepts the confirmed registration details", () => {
    const result = businessProfileSchema.safeParse(VALID_PROFILE);

    expect(result.success).toBe(true);
  });

  it("accepts every spelling of a TIN", () => {
    for (const tin of ["669891847", "669-891-847", "669-891-847-00000"]) {
      expect(
        businessProfileSchema.safeParse({ ...VALID_PROFILE, tin }).success,
        tin,
      ).toBe(true);
    }
  });

  it("rejects a malformed TIN", () => {
    for (const tin of ["12345", "669-891-84X", ""]) {
      expect(
        businessProfileSchema.safeParse({ ...VALID_PROFILE, tin }).success,
        tin,
      ).toBe(false);
    }
  });

  it("requires the fields an invoice must show", () => {
    for (const field of ["registeredName", "addressLine1", "city"] as const) {
      const result = businessProfileSchema.safeParse({
        ...VALID_PROFILE,
        [field]: "",
      });

      expect(result.success, field).toBe(false);
    }
  });

  it("validates an RDO code and upper-cases it", () => {
    const result = businessProfileSchema.safeParse({
      ...VALID_PROFILE,
      rdoCode: "080a",
    });

    expect(result.success).toBe(true);
    expect(result.data?.rdoCode).toBe("080A");

    expect(
      businessProfileSchema.safeParse({ ...VALID_PROFILE, rdoCode: "not-a-code" })
        .success,
    ).toBe(false);
  });

  it("validates the postal code and email", () => {
    expect(
      businessProfileSchema.safeParse({ ...VALID_PROFILE, postalCode: "6000" })
        .success,
    ).toBe(true);
    expect(
      businessProfileSchema.safeParse({ ...VALID_PROFILE, postalCode: "60000" })
        .success,
    ).toBe(false);
    expect(
      businessProfileSchema.safeParse({
        ...VALID_PROFILE,
        contactEmail: "not-an-email",
      }).success,
    ).toBe(false);
  });

  it("rejects unknown keys", () => {
    expect(
      businessProfileSchema.safeParse({ ...VALID_PROFILE, vatStatus: "VAT" })
        .success,
    ).toBe(false);
  });
});

describe("taxConfigurationSchema", () => {
  it("accepts the confirmed non-VAT configuration", () => {
    const result = taxConfigurationSchema.safeParse({
      registrationType: "NON_VAT_PERCENTAGE",
      effectiveFrom: "2026-01-01",
      invoiceNotice: "THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX",
      invoiceThreshold: "500.00",
    });

    expect(result.success).toBe(true);
    expect(result.data?.accountingPeriod).toBe("CALENDAR");
    expect(result.data?.fiscalYearStartMonth).toBe(1);
    expect(result.data?.effectiveFrom.toISOString()).toBe(
      "2026-01-01T00:00:00.000Z",
    );
  });

  it("parses dates to UTC midnight, never a local one", () => {
    const result = taxConfigurationSchema.safeParse({
      registrationType: "NON_VAT_PERCENTAGE",
      effectiveFrom: "2026-07-01",
    });

    expect(result.data?.effectiveFrom.toISOString()).toBe(
      "2026-07-01T00:00:00.000Z",
    );
  });

  it("rejects a date that does not exist", () => {
    expect(
      taxConfigurationSchema.safeParse({
        registrationType: "NON_VAT_PERCENTAGE",
        effectiveFrom: "2026-02-30",
      }).success,
    ).toBe(false);

    expect(
      taxConfigurationSchema.safeParse({
        registrationType: "NON_VAT_PERCENTAGE",
        effectiveFrom: "01/01/2026",
      }).success,
    ).toBe(false);
  });

  it("rejects a calendar period that does not start in January", () => {
    const result = taxConfigurationSchema.safeParse({
      registrationType: "NON_VAT_PERCENTAGE",
      effectiveFrom: "2026-01-01",
      accountingPeriod: "CALENDAR",
      fiscalYearStartMonth: 7,
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["fiscalYearStartMonth"]);
  });

  it("allows a fiscal period to start in any month", () => {
    expect(
      taxConfigurationSchema.safeParse({
        registrationType: "NON_VAT_PERCENTAGE",
        effectiveFrom: "2026-01-01",
        accountingPeriod: "FISCAL",
        fiscalYearStartMonth: 7,
      }).success,
    ).toBe(true);
  });

  it("rejects an unknown registration type", () => {
    expect(
      taxConfigurationSchema.safeParse({
        registrationType: "PERCENTAGE",
        effectiveFrom: "2026-01-01",
      }).success,
    ).toBe(false);
  });
});

describe("taxRateSchema", () => {
  it("accepts the 3% percentage tax on gross sales", () => {
    const result = taxRateSchema.safeParse({
      kind: "PERCENTAGE_TAX",
      basis: "GROSS_SALES",
      rate: "3",
      effectiveFrom: "2023-07-01",
      legalBasis: "NIRC Sec. 116",
    });

    expect(result.success).toBe(true);
  });

  it("refuses to put percentage tax on an invoice line", () => {
    // The whole point of `basis`: a non-VAT seller charging a 3% line to a
    // customer is wrong, so the configuration cannot express it.
    const result = taxRateSchema.safeParse({
      kind: "PERCENTAGE_TAX",
      basis: "INVOICE_LINE",
      rate: "3",
      effectiveFrom: "2023-07-01",
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["basis"]);
  });

  it("refuses to treat VAT as a gross-sales tax", () => {
    const result = taxRateSchema.safeParse({
      kind: "VAT",
      basis: "GROSS_SALES",
      rate: "12",
      effectiveFrom: "2026-01-01",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a rate outside 0-100", () => {
    for (const rate of ["-1", "150"]) {
      expect(
        taxRateSchema.safeParse({
          kind: "PERCENTAGE_TAX",
          basis: "GROSS_SALES",
          rate,
          effectiveFrom: "2023-07-01",
        }).success,
        rate,
      ).toBe(false);
    }
  });

  it("rejects an end date on or before the start", () => {
    expect(
      taxRateSchema.safeParse({
        kind: "PERCENTAGE_TAX",
        basis: "GROSS_SALES",
        rate: "1",
        effectiveFrom: "2020-07-01",
        effectiveTo: "2020-07-01",
      }).success,
    ).toBe(false);
  });

  it("accepts the historical 1% range", () => {
    expect(
      taxRateSchema.safeParse({
        kind: "PERCENTAGE_TAX",
        basis: "GROSS_SALES",
        rate: "1",
        effectiveFrom: "2020-07-01",
        effectiveTo: "2023-07-01",
      }).success,
    ).toBe(true);
  });
});

describe("documentSequenceSchema", () => {
  it("accepts a system-generated series", () => {
    const result = documentSequenceSchema.safeParse({
      documentType: "SALES_INVOICE",
    });

    expect(result.success).toBe(true);
    expect(result.data?.padding).toBe(6);
    expect(result.data?.nextNumber).toBe(1);
    expect(result.data?.prefix).toBe("");
  });

  it("accepts an Authority to Print range", () => {
    expect(
      documentSequenceSchema.safeParse({
        documentType: "SALES_INVOICE",
        atpNumber: "ATP-2026-0001",
        atpIssuedAt: "2026-01-15",
        rangeStart: 1,
        rangeEnd: 5000,
      }).success,
    ).toBe(true);
  });

  it("requires both ends of a range", () => {
    const result = documentSequenceSchema.safeParse({
      documentType: "SALES_INVOICE",
      rangeStart: 1,
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["rangeEnd"]);
  });

  it("rejects a reversed range", () => {
    expect(
      documentSequenceSchema.safeParse({
        documentType: "SALES_INVOICE",
        rangeStart: 500,
        rangeEnd: 100,
      }).success,
    ).toBe(false);
  });

  it("rejects a prefix with unusable characters", () => {
    expect(
      documentSequenceSchema.safeParse({
        documentType: "QUOTE",
        prefix: "Q/2026 ",
      }).success,
    ).toBe(false);
  });
});
