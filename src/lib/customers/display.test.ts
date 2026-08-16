import { describe, expect, it } from "vitest";

import {
  displayName,
  formatAddress,
  initials,
  isOrganisation,
  personName,
  secondaryName,
} from "./display";

describe("personName", () => {
  it("joins the parts that exist", () => {
    expect(personName({ firstName: "Juan", lastName: "Dela Cruz" })).toBe(
      "Juan Dela Cruz",
    );
    expect(personName({ firstName: "Juan" })).toBe("Juan");
    expect(personName({ lastName: "Dela Cruz" })).toBe("Dela Cruz");
  });

  it("treats blank and missing the same", () => {
    expect(personName({ firstName: "  ", lastName: null })).toBeNull();
    expect(personName({})).toBeNull();
  });

  it("trims stray whitespace so names do not collide with doubles", () => {
    expect(personName({ firstName: " Juan ", lastName: " Cruz " })).toBe(
      "Juan Cruz",
    );
  });
});

describe("displayName", () => {
  it("prefers the company name — that is what goes on the invoice", () => {
    expect(
      displayName({
        firstName: "Juan",
        lastName: "Dela Cruz",
        companyName: "Cruz Trading",
      }),
    ).toBe("Cruz Trading");
  });

  it("falls back to the person's name", () => {
    expect(displayName({ firstName: "Juan", lastName: "Dela Cruz" })).toBe(
      "Juan Dela Cruz",
    );
  });

  it("uses the placeholder only when there is nothing at all", () => {
    // The database CHECK should make this unreachable, but a display helper
    // must not render "undefined" if it ever is.
    expect(displayName({})).toBe("Unnamed customer");
    expect(displayName({}, "No name")).toBe("No name");
  });
});

describe("secondaryName", () => {
  it("shows the contact person under a company", () => {
    expect(
      secondaryName({ companyName: "Cruz Trading", contactPerson: "Ana Cruz" }),
    ).toBe("Ana Cruz");
  });

  it("falls back to the person's name under a company", () => {
    expect(
      secondaryName({
        companyName: "Cruz Trading",
        firstName: "Juan",
        lastName: "Dela Cruz",
      }),
    ).toBe("Juan Dela Cruz");
  });

  it("is null for a person, so the name is not printed twice", () => {
    expect(secondaryName({ firstName: "Juan", lastName: "Dela Cruz" })).toBeNull();
  });
});

describe("formatAddress", () => {
  it("joins the parts in postal order", () => {
    expect(
      formatAddress({
        addressLine1: "P2",
        barangay: "Bañadero",
        city: "Daraga",
        province: "Albay",
      }),
    ).toBe("P2, Bañadero, Daraga, Albay");
  });

  it("keeps the postal code with the city", () => {
    expect(
      formatAddress({ city: "Daraga", postalCode: "4501", province: "Albay" }),
    ).toBe("Daraga 4501, Albay");
  });

  it("skips missing and blank parts without leaving stray commas", () => {
    expect(
      formatAddress({
        addressLine1: "P2",
        addressLine2: "  ",
        barangay: null,
        city: "Daraga",
      }),
    ).toBe("P2, Daraga");
  });

  it("returns an empty string when nothing is known", () => {
    expect(formatAddress({})).toBe("");
  });
});

describe("initials", () => {
  it("uses up to two words of a company name", () => {
    expect(initials({ companyName: "Cruz Trading Corporation" })).toBe("CT");
    expect(initials({ companyName: "Cruz" })).toBe("C");
  });

  it("uses first and last initials for a person", () => {
    expect(initials({ firstName: "Juan", lastName: "Dela Cruz" })).toBe("JD");
    expect(initials({ firstName: "Juan" })).toBe("J");
  });

  it("falls back to a question mark", () => {
    expect(initials({})).toBe("?");
  });
});

describe("isOrganisation", () => {
  it("separates organisations from people", () => {
    expect(isOrganisation("BUSINESS")).toBe(true);
    expect(isOrganisation("GOVERNMENT")).toBe(true);
    expect(isOrganisation("MARKETPLACE")).toBe(true);
    expect(isOrganisation("INDIVIDUAL")).toBe(false);
    expect(isOrganisation("WALK_IN")).toBe(false);
    expect(isOrganisation("ONLINE")).toBe(false);
  });
});
