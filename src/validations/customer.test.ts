import { describe, expect, it } from "vitest";

import { customerSchema, customerStatusSchema } from "./customer";

describe("customerSchema — names per type", () => {
  it("accepts a person with just a first name", () => {
    const result = customerSchema.safeParse({
      type: "INDIVIDUAL",
      firstName: "Juan",
    });

    expect(result.success).toBe(true);
    expect(result.data?.status).toBe("ACTIVE");
  });

  it("requires a company name for an organisation", () => {
    for (const type of ["BUSINESS", "GOVERNMENT", "MARKETPLACE"]) {
      const result = customerSchema.safeParse({ type, firstName: "Juan" });

      expect(result.success, type).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["companyName"]);
    }
  });

  it("accepts an organisation with a company name", () => {
    expect(
      customerSchema.safeParse({
        type: "BUSINESS",
        companyName: "Cruz Trading",
        contactPerson: "Ana Cruz",
      }).success,
    ).toBe(true);
  });

  it("requires some name for a person", () => {
    const result = customerSchema.safeParse({ type: "WALK_IN" });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["firstName"]);
  });

  it("lets a sole proprietor be a person with a company name", () => {
    expect(
      customerSchema.safeParse({
        type: "INDIVIDUAL",
        firstName: "Juan",
        companyName: "JDC Printing",
      }).success,
    ).toBe(true);
  });

  it("treats whitespace-only names as missing", () => {
    expect(
      customerSchema.safeParse({ type: "INDIVIDUAL", firstName: "   " }).success,
    ).toBe(false);
  });
});

describe("customerSchema — contact details", () => {
  const base = { type: "INDIVIDUAL", firstName: "Juan" };

  it("accepts a blank email as absent rather than invalid", () => {
    const result = customerSchema.safeParse({ ...base, email: "" });

    expect(result.success).toBe(true);
    expect(result.data?.email).toBeUndefined();
  });

  it("rejects a malformed email", () => {
    expect(
      customerSchema.safeParse({ ...base, email: "not-an-email" }).success,
    ).toBe(false);
  });

  it("validates the postal code", () => {
    expect(
      customerSchema.safeParse({ ...base, postalCode: "4501" }).success,
    ).toBe(true);
    expect(
      customerSchema.safeParse({ ...base, postalCode: "450" }).success,
    ).toBe(false);
    expect(customerSchema.safeParse({ ...base, postalCode: "" }).success).toBe(
      true,
    );
  });

  it("accepts every spelling of a TIN, and rejects nonsense", () => {
    for (const tin of ["669891847", "669-891-847", "669-891-847-00000", ""]) {
      expect(customerSchema.safeParse({ ...base, tin }).success, tin).toBe(true);
    }

    expect(customerSchema.safeParse({ ...base, tin: "12345" }).success).toBe(
      false,
    );
  });

  it("trims stored values", () => {
    const result = customerSchema.safeParse({
      ...base,
      firstName: "  Juan  ",
      city: "  Daraga  ",
    });

    expect(result.data?.firstName).toBe("Juan");
    expect(result.data?.city).toBe("Daraga");
  });
});

describe("customerSchema — surface", () => {
  it("rejects unknown keys so a client cannot set arbitrary columns", () => {
    expect(
      customerSchema.safeParse({
        type: "INDIVIDUAL",
        firstName: "Juan",
        customerCode: "C-00001",
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown type or status", () => {
    expect(
      customerSchema.safeParse({ type: "ROBOT", firstName: "Juan" }).success,
    ).toBe(false);
    expect(
      customerSchema.safeParse({
        type: "INDIVIDUAL",
        firstName: "Juan",
        status: "DELETED",
      }).success,
    ).toBe(false);
  });
});

describe("customerStatusSchema", () => {
  const id = "0195f2a0-0000-7000-8000-000000000000";

  it("accepts a real status change", () => {
    expect(customerStatusSchema.safeParse({ id, status: "ARCHIVED" }).success).toBe(
      true,
    );
  });

  it("rejects a non-uuid id and an unknown status", () => {
    expect(
      customerStatusSchema.safeParse({ id: "1", status: "ARCHIVED" }).success,
    ).toBe(false);
    expect(
      customerStatusSchema.safeParse({ id, status: "DELETED" }).success,
    ).toBe(false);
  });
});
