import { describe, expect, it } from "vitest";

import {
  assertValidRange,
  coversDate,
  EffectiveDatingError,
  findOverlaps,
  resolveEffective,
  supersedePatch,
} from "./effective";
import { utcDate } from "./tax/periods";

const RATE_1_PERCENT = {
  name: "1%",
  effectiveFrom: utcDate(2020, 7, 1),
  effectiveTo: utcDate(2023, 7, 1),
};

const RATE_3_PERCENT = {
  name: "3%",
  effectiveFrom: utcDate(2023, 7, 1),
  effectiveTo: null,
};

const RATES = [RATE_1_PERCENT, RATE_3_PERCENT];

describe("coversDate", () => {
  it("includes the start and excludes the end", () => {
    expect(coversDate(RATE_1_PERCENT, utcDate(2020, 7, 1))).toBe(true);
    expect(coversDate(RATE_1_PERCENT, utcDate(2023, 6, 30))).toBe(true);
    // The changeover day belongs to the new rate, not the old one.
    expect(coversDate(RATE_1_PERCENT, utcDate(2023, 7, 1))).toBe(false);
    expect(coversDate(RATE_1_PERCENT, utcDate(2020, 6, 30))).toBe(false);
  });

  it("treats a null end as still in force", () => {
    expect(coversDate(RATE_3_PERCENT, utcDate(2030, 1, 1))).toBe(true);
  });
});

describe("resolveEffective", () => {
  it("reproduces a past period with the rate that applied then", () => {
    expect(resolveEffective(RATES, utcDate(2022, 5, 15))?.name).toBe("1%");
    expect(resolveEffective(RATES, utcDate(2026, 8, 13))?.name).toBe("3%");
  });

  it("resolves the changeover day to the new record", () => {
    expect(resolveEffective(RATES, utcDate(2023, 7, 1))?.name).toBe("3%");
    expect(resolveEffective(RATES, utcDate(2023, 6, 30))?.name).toBe("1%");
  });

  it("returns null when nothing was in force", () => {
    expect(resolveEffective(RATES, utcDate(2019, 1, 1))).toBeNull();
    expect(resolveEffective([], utcDate(2026, 1, 1))).toBeNull();
  });

  it("refuses to choose between overlapping records", () => {
    const overlapping = [
      RATE_3_PERCENT,
      { name: "duplicate", effectiveFrom: utcDate(2024, 1, 1), effectiveTo: null },
    ];

    expect(() => resolveEffective(overlapping, utcDate(2026, 1, 1))).toThrow(
      EffectiveDatingError,
    );
  });
});

describe("findOverlaps", () => {
  it("finds nothing in a sound set", () => {
    expect(findOverlaps(RATES)).toEqual([]);
  });

  it("treats touching ranges as non-overlapping", () => {
    // 1% ends the day 3% begins — half-open ranges share no day.
    expect(findOverlaps([RATE_1_PERCENT, RATE_3_PERCENT])).toHaveLength(0);
  });

  it("finds a genuine overlap regardless of input order", () => {
    const a = { effectiveFrom: utcDate(2026, 1, 1), effectiveTo: utcDate(2026, 6, 1) };
    const b = { effectiveFrom: utcDate(2026, 5, 1), effectiveTo: null };

    expect(findOverlaps([a, b])).toHaveLength(1);
    expect(findOverlaps([b, a])).toHaveLength(1);
  });

  it("finds two open-ended records overlapping", () => {
    const a = { effectiveFrom: utcDate(2024, 1, 1), effectiveTo: null };
    const b = { effectiveFrom: utcDate(2026, 1, 1), effectiveTo: null };

    expect(findOverlaps([a, b])).toHaveLength(1);
  });
});

describe("assertValidRange", () => {
  it("accepts an open range and an ordered one", () => {
    expect(() => assertValidRange(RATE_3_PERCENT)).not.toThrow();
    expect(() => assertValidRange(RATE_1_PERCENT)).not.toThrow();
  });

  it("rejects an end on or before the start", () => {
    expect(() =>
      assertValidRange({
        effectiveFrom: utcDate(2026, 6, 1),
        effectiveTo: utcDate(2026, 6, 1),
      }),
    ).toThrow(EffectiveDatingError);

    expect(() =>
      assertValidRange({
        effectiveFrom: utcDate(2026, 6, 1),
        effectiveTo: utcDate(2026, 1, 1),
      }),
    ).toThrow(EffectiveDatingError);
  });
});

describe("supersedePatch", () => {
  it("closes the open record on the day the new one starts", () => {
    const patch = supersedePatch(RATES, utcDate(2027, 1, 1));

    expect(patch?.record.name).toBe("3%");
    expect(patch?.effectiveTo).toEqual(utcDate(2027, 1, 1));
  });

  it("returns null when there is nothing to supersede", () => {
    expect(supersedePatch([], utcDate(2026, 1, 1))).toBeNull();
    expect(supersedePatch([RATE_1_PERCENT], utcDate(2026, 1, 1))).toBeNull();
  });

  it("refuses to start a new version at or before the current one", () => {
    expect(() => supersedePatch(RATES, utcDate(2023, 7, 1))).toThrow(EffectiveDatingError);
    expect(() => supersedePatch(RATES, utcDate(2020, 1, 1))).toThrow(EffectiveDatingError);
  });

  it("refuses to act when two records are already open", () => {
    const broken = [
      RATE_3_PERCENT,
      { name: "other", effectiveFrom: utcDate(2025, 1, 1), effectiveTo: null },
    ];

    expect(() => supersedePatch(broken, utcDate(2027, 1, 1))).toThrow(EffectiveDatingError);
  });
});
