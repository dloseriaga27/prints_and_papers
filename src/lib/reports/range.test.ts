import { describe, expect, it } from "vitest";

import {
  parseRangeParams,
  resolveRange,
  shiftRange,
  REPORT_PERIODS,
  REPORT_PERIOD_LABELS,
} from "./range";

/**
 * Report ranges (CLAUDE.md — "Testing / Reports": daily, monthly, quarterly,
 * annual).
 *
 * The boundaries are the whole point. Every timestamp in this system is a real
 * instant and the business day runs UTC+8, so a range built from UTC midnights
 * files late-evening sales in the wrong period — an error nobody finds until a
 * return has been filed.
 */

/** An instant, given a Manila wall-clock time. */
function manila(text: string): Date {
  return new Date(`${text}+08:00`);
}

describe("resolveRange — day", () => {
  it("covers one Manila day", () => {
    const range = resolveRange("DAY", manila("2026-08-16T14:00:00"));

    expect(range.startDate).toBe("2026-08-16");
    expect(range.endDate).toBe("2026-08-16");
    expect(range.label).toBe("2026-08-16");
    expect(range.end.getTime() - range.start.getTime()).toBe(86_400_000);
  });

  it("starts at 16:00 UTC the day before", () => {
    // Manila midnight on the 16th is 16:00 UTC on the 15th.
    const range = resolveRange("DAY", manila("2026-08-16T09:00:00"));

    expect(range.start.toISOString()).toBe("2026-08-15T16:00:00.000Z");
  });

  it("keeps a late-evening sale in the same day", () => {
    // 23:30 Manila on the 16th is 15:30 UTC on the 16th — inside the range.
    const range = resolveRange("DAY", manila("2026-08-16T09:00:00"));
    const sale = manila("2026-08-16T23:30:00");

    expect(sale.getTime()).toBeGreaterThanOrEqual(range.start.getTime());
    expect(sale.getTime()).toBeLessThan(range.end.getTime());
  });

  it("keeps an after-midnight sale out of the previous day", () => {
    // 00:30 Manila on the 17th is 16:30 UTC on the 16th. A range built from
    // UTC midnights would wrongly count it in the 16th.
    const range = resolveRange("DAY", manila("2026-08-16T09:00:00"));
    const sale = manila("2026-08-17T00:30:00");

    expect(sale.getTime()).toBeGreaterThanOrEqual(range.end.getTime());
  });
});

describe("resolveRange — month", () => {
  it("covers the calendar month", () => {
    const range = resolveRange("MONTH", manila("2026-08-16T12:00:00"));

    expect(range.startDate).toBe("2026-08-01");
    expect(range.endDate).toBe("2026-08-31");
    expect(range.label).toBe("August 2026");
  });

  it("handles February in a leap year", () => {
    const range = resolveRange("MONTH", manila("2028-02-10T12:00:00"));

    expect(range.startDate).toBe("2028-02-01");
    expect(range.endDate).toBe("2028-02-29");
  });

  it("puts the last evening of the month inside it", () => {
    const range = resolveRange("MONTH", manila("2026-08-16T12:00:00"));
    const sale = manila("2026-08-31T22:00:00");

    expect(sale.getTime()).toBeLessThan(range.end.getTime());
  });

  it("puts the first hour of the next month outside it", () => {
    const range = resolveRange("MONTH", manila("2026-08-16T12:00:00"));
    const sale = manila("2026-09-01T00:30:00");

    expect(sale.getTime()).toBeGreaterThanOrEqual(range.end.getTime());
  });
});

describe("resolveRange — quarter and year", () => {
  it("covers the calendar quarter", () => {
    const range = resolveRange("QUARTER", manila("2026-08-16T12:00:00"));

    expect(range.startDate).toBe("2026-07-01");
    expect(range.endDate).toBe("2026-09-30");
    expect(range.label).toBe("2026 Q3");
  });

  it("covers the calendar year", () => {
    const range = resolveRange("YEAR", manila("2026-08-16T12:00:00"));

    expect(range.startDate).toBe("2026-01-01");
    expect(range.endDate).toBe("2026-12-31");
    expect(range.label).toBe("2026");
  });

  it("follows a fiscal year that does not start in January", () => {
    // A July-start fiscal year puts August in Q1 of FY2026.
    const range = resolveRange("QUARTER", manila("2026-08-16T12:00:00"), 7);

    expect(range.startDate).toBe("2026-07-01");
    expect(range.label).toBe("2026 Q1");
  });

  it("agrees with the tax period of the same length", () => {
    // A report and a return for the same quarter must cover the same days, or
    // the figures will not match what was filed.
    const quarter = resolveRange("QUARTER", manila("2026-05-05T12:00:00"));

    expect(quarter.startDate).toBe("2026-04-01");
    expect(quarter.endDate).toBe("2026-06-30");
  });
});

describe("shiftRange", () => {
  it("steps back a day", () => {
    const range = resolveRange("DAY", manila("2026-08-16T12:00:00"));

    expect(shiftRange(range, -1).startDate).toBe("2026-08-15");
    expect(shiftRange(range, 1).startDate).toBe("2026-08-17");
  });

  it("steps months without drifting across unequal lengths", () => {
    // Stepping by a fixed number of days would land in the wrong month here.
    const march = resolveRange("MONTH", manila("2026-03-31T12:00:00"));

    expect(shiftRange(march, -1).label).toBe("February 2026");
    expect(shiftRange(march, 1).label).toBe("April 2026");
  });

  it("steps across a year boundary", () => {
    const january = resolveRange("MONTH", manila("2026-01-10T12:00:00"));

    expect(shiftRange(january, -1).label).toBe("December 2025");
  });

  it("steps quarters and years", () => {
    const q3 = resolveRange("QUARTER", manila("2026-08-16T12:00:00"));

    expect(shiftRange(q3, -1).label).toBe("2026 Q2");
    expect(shiftRange(q3, 1).label).toBe("2026 Q4");
    expect(shiftRange(q3, 2).label).toBe("2027 Q1");

    const year = resolveRange("YEAR", manila("2026-08-16T12:00:00"));

    expect(shiftRange(year, -1).label).toBe("2025");
  });

  it("round-trips", () => {
    for (const period of REPORT_PERIODS) {
      const range = resolveRange(period, manila("2026-08-16T12:00:00"));

      expect(shiftRange(shiftRange(range, 1), -1).startDate).toBe(
        range.startDate,
      );
    }
  });
});

describe("parseRangeParams", () => {
  const now = manila("2026-08-16T12:00:00");

  it("defaults to the current month", () => {
    expect(parseRangeParams({}, now).label).toBe("August 2026");
  });

  it("reads the period and the date", () => {
    const range = parseRangeParams({ period: "QUARTER", on: "2026-02-10" }, now);

    expect(range.label).toBe("2026 Q1");
  });

  it("ignores a period it does not know", () => {
    expect(parseRangeParams({ period: "FORTNIGHT" }, now).label).toBe(
      "August 2026",
    );
  });

  it("ignores a date it cannot read", () => {
    expect(parseRangeParams({ on: "not-a-date" }, now).label).toBe(
      "August 2026",
    );
  });

  it("labels every period", () => {
    for (const period of REPORT_PERIODS) {
      expect(REPORT_PERIOD_LABELS[period]).toBeTruthy();
    }
  });
});
