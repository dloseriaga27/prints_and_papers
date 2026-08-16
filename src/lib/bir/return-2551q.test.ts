import { describe, expect, it } from "vitest";

import { TaxError } from "@/lib/tax/errors";

import {
  ATC_SECTION_116,
  compute2551Q,
  findBlockers,
} from "./return-2551q";

/**
 * BIR Form 2551Q worksheet.
 *
 * These figures would be keyed onto a return, so the refusals matter as much as
 * the arithmetic. Line names and the ATC follow published guidance recorded in
 * BIR_REQUIREMENTS.md — re-check them against the BIR issuance before filing.
 */

describe("compute2551Q", () => {
  it("works the return down from gross sales", () => {
    const result = compute2551Q("100000", "3");

    expect(result.atc).toBe(ATC_SECTION_116);
    expect(result.taxableAmount.toFixed(2)).toBe("100000.00");
    expect(result.taxRate.toFixed(2)).toBe("3.00");
    expect(result.taxDue.toFixed(2)).toBe("3000.00");
    expect(result.taxStillPayable.toFixed(2)).toBe("3000.00");
    expect(result.totalAmountPayable.toFixed(2)).toBe("3000.00");
  });

  it("uses the rate it is given, not a constant", () => {
    // The rate was 1% under CREATE from July 2020 to June 2023, so a return for
    // that period must compute at 1%.
    expect(compute2551Q("100000", "1").taxDue.toFixed(2)).toBe("1000.00");
  });

  it("rounds the tax due to centavos", () => {
    expect(compute2551Q("12345.67", "3").taxDue.toFixed(2)).toBe("370.37");
  });

  it("subtracts creditable tax withheld", () => {
    const result = compute2551Q("100000", "3", undefined, {
      creditableWithheld: "500",
    });

    expect(result.creditableWithheld.toFixed(2)).toBe("500.00");
    expect(result.totalCredits.toFixed(2)).toBe("500.00");
    expect(result.taxStillPayable.toFixed(2)).toBe("2500.00");
  });

  it("subtracts a tax credit certificate as well", () => {
    const result = compute2551Q("100000", "3", undefined, {
      creditableWithheld: "500",
      taxCreditCertificate: "200",
    });

    expect(result.totalCredits.toFixed(2)).toBe("700.00");
    expect(result.taxStillPayable.toFixed(2)).toBe("2300.00");
  });

  it("reports an overpayment as a negative rather than clamping it", () => {
    // The form has a line for an overpayment. Hiding it would lose a real
    // asset the business can carry forward.
    const result = compute2551Q("100000", "3", undefined, {
      creditableWithheld: "4000",
    });

    expect(result.taxStillPayable.toFixed(2)).toBe("-1000.00");
    expect(result.totalAmountPayable.toFixed(2)).toBe("-1000.00");
  });

  it("adds penalties on top of what is still payable", () => {
    const result = compute2551Q(
      "100000",
      "3",
      undefined,
      { creditableWithheld: "500" },
      { surcharge: "625", interest: "50", compromise: "1000" },
    );

    expect(result.totalPenalties.toFixed(2)).toBe("1675.00");
    expect(result.totalAmountPayable.toFixed(2)).toBe("4175.00");
  });

  it("computes a nil return for a quarter with no sales", () => {
    const result = compute2551Q("0", "3");

    expect(result.taxDue.toFixed(2)).toBe("0.00");
    expect(result.totalAmountPayable.toFixed(2)).toBe("0.00");
  });

  it("refuses negative gross sales", () => {
    // A negative figure means the sales aggregation is wrong, and taxing it
    // would produce a negative liability nobody asked for.
    expect(() => compute2551Q("-1", "3")).toThrow(TaxError);
  });

  it("refuses a negative credit", () => {
    // A negative credit is an amount owed dressed as a credit — it would
    // increase the liability without appearing on any line.
    expect(() =>
      compute2551Q("100000", "3", undefined, { creditableWithheld: "-1" }),
    ).toThrow(TaxError);
  });

  it("refuses a rate outside 0 to 100", () => {
    expect(() => compute2551Q("100000", "101")).toThrow(TaxError);
    expect(() => compute2551Q("100000", "-1")).toThrow(TaxError);
  });

  it("explains its own derivation", () => {
    const result = compute2551Q("100000", "3", undefined, {
      creditableWithheld: "500",
    });

    expect(result.steps.join(" ")).toContain("3%");
    expect(result.steps.join(" ")).toContain("still payable");
  });
});

describe("findBlockers", () => {
  const profile = { tin: "669-891-847", rdoCode: "045" };
  const nonVat = {
    registrationType: "NON_VAT_PERCENTAGE",
    incomeTaxRegime: "GRADUATED",
  };

  it("finds nothing wrong with a complete setup", () => {
    expect(
      findBlockers({ configuration: nonVat, ratePercent: "3", profile }),
    ).toEqual([]);
  });

  it("blocks when the 8% option is elected", () => {
    // The 8% option is in lieu of percentage tax, so no 2551Q is filed at all.
    const blockers = findBlockers({
      configuration: {
        registrationType: "NON_VAT_PERCENTAGE",
        incomeTaxRegime: "EIGHT_PERCENT_GROSS",
      },
      ratePercent: "3",
      profile,
    });

    expect(blockers[0]?.code).toBe("EIGHT_PERCENT_ELECTED");
    expect(blockers[0]?.severity).toBe("blocking");
  });

  it("warns when the regime is unknown", () => {
    const blockers = findBlockers({
      configuration: {
        registrationType: "NON_VAT_PERCENTAGE",
        incomeTaxRegime: null,
      },
      ratePercent: "3",
      profile,
    });

    expect(blockers.map((blocker) => blocker.code)).toContain("REGIME_UNKNOWN");
    expect(
      blockers.find((blocker) => blocker.code === "REGIME_UNKNOWN")?.severity,
    ).toBe("warning");
  });

  it("blocks a VAT-registered business", () => {
    const blockers = findBlockers({
      configuration: { registrationType: "VAT", incomeTaxRegime: "GRADUATED" },
      ratePercent: "12",
      profile,
    });

    expect(blockers.map((blocker) => blocker.code)).toContain(
      "NOT_PERCENTAGE_TAX",
    );
  });

  it("blocks when no rate is in force", () => {
    const blockers = findBlockers({
      configuration: nonVat,
      ratePercent: null,
      profile,
    });

    expect(blockers.map((blocker) => blocker.code)).toContain("NO_RATE");
  });

  it("blocks a missing TIN and warns on a missing RDO", () => {
    const blockers = findBlockers({
      configuration: nonVat,
      ratePercent: "3",
      profile: { tin: null, rdoCode: null },
    });

    const byCode = new Map(
      blockers.map((blocker) => [blocker.code, blocker.severity]),
    );

    expect(byCode.get("NO_TIN")).toBe("blocking");
    expect(byCode.get("NO_RDO")).toBe("warning");
  });

  it("stops at the configuration when there is none", () => {
    const blockers = findBlockers({
      configuration: null,
      ratePercent: null,
      profile: null,
    });

    expect(blockers).toHaveLength(1);
    expect(blockers[0]?.code).toBe("NO_CONFIGURATION");
  });

  it("reports every problem at once rather than the first", () => {
    // Someone who fixes one and then discovers another is worse served than
    // someone who sees all of them together.
    const blockers = findBlockers({
      configuration: {
        registrationType: "NON_VAT_PERCENTAGE",
        incomeTaxRegime: null,
      },
      ratePercent: null,
      profile: { tin: null, rdoCode: null },
    });

    expect(blockers.length).toBeGreaterThan(2);
  });
});
