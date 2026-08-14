import { describe, expect, it } from "vitest";

import { generatesOwnSeries, requiresAuthorisedRange } from "./authorisation";

describe("requiresAuthorisedRange", () => {
  it("is true for pre-printed serials", () => {
    // BIR-printed booklets and loose-leaf both carry serials printed by an
    // accredited printer under an Authority to Print.
    expect(requiresAuthorisedRange("MANUAL_ATP")).toBe(true);
    expect(requiresAuthorisedRange("LOOSE_LEAF")).toBe(true);
  });

  it("is false when the system is the authorised issuer", () => {
    expect(requiresAuthorisedRange("CAS")).toBe(false);
    expect(requiresAuthorisedRange("POS")).toBe(false);
  });

  it("is false when the regime is unknown", () => {
    expect(requiresAuthorisedRange(null)).toBe(false);
  });
});

describe("generatesOwnSeries", () => {
  it("is true only for CAS and POS", () => {
    expect(generatesOwnSeries("CAS")).toBe(true);
    expect(generatesOwnSeries("POS")).toBe(true);
    expect(generatesOwnSeries("MANUAL_ATP")).toBe(false);
    expect(generatesOwnSeries("LOOSE_LEAF")).toBe(false);
  });

  it("is not the negation of requiresAuthorisedRange", () => {
    // An unset regime is neither: nothing may be issued until it is known.
    expect(requiresAuthorisedRange(null)).toBe(false);
    expect(generatesOwnSeries(null)).toBe(false);
  });
});
