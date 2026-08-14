import { describe, expect, it } from "vitest";

import { TaxError } from "./errors";
import {
  formatDate,
  manilaCalendarDate,
  manilaDate,
  nextWorkingDay,
  percentageTaxDeadline,
  periodBounds,
  periodContainsDate,
  periodContaining,
  periodLabel,
  utcDate,
} from "./periods";

describe("periodBounds — calendar year", () => {
  it("returns the four BIR quarters (PROJECT_SPEC.md §31)", () => {
    const expected = [
      ["2026-01-01", "2026-03-31"],
      ["2026-04-01", "2026-06-30"],
      ["2026-07-01", "2026-09-30"],
      ["2026-10-01", "2026-12-31"],
    ];

    expected.forEach(([start, end], index) => {
      const bounds = periodBounds("QUARTERLY", 2026, index + 1);

      expect(formatDate(bounds.startDate)).toBe(start);
      expect(formatDate(bounds.endDate)).toBe(end);
    });
  });

  it("handles month lengths and leap years", () => {
    expect(formatDate(periodBounds("MONTHLY", 2026, 2).endDate)).toBe("2026-02-28");
    expect(formatDate(periodBounds("MONTHLY", 2024, 2).endDate)).toBe("2024-02-29");
    expect(formatDate(periodBounds("MONTHLY", 2026, 12).endDate)).toBe("2026-12-31");
  });

  it("returns the full calendar year for an annual period", () => {
    const bounds = periodBounds("ANNUAL", 2026, 1);

    expect(formatDate(bounds.startDate)).toBe("2026-01-01");
    expect(formatDate(bounds.endDate)).toBe("2026-12-31");
  });

  it("produces UTC midnights, so a UTC+8 server cannot shift a period", () => {
    const bounds = periodBounds("QUARTERLY", 2026, 1);

    expect(bounds.startDate.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(bounds.endDate.toISOString()).toBe("2026-03-31T00:00:00.000Z");
  });
});

describe("periodBounds — fiscal year", () => {
  it("starts the year in the configured month", () => {
    const bounds = periodBounds("ANNUAL", 2026, 1, 7);

    expect(formatDate(bounds.startDate)).toBe("2026-07-01");
    expect(formatDate(bounds.endDate)).toBe("2027-06-30");
  });

  it("rolls fiscal quarters into the next calendar year", () => {
    const q1 = periodBounds("QUARTERLY", 2026, 1, 7);
    const q3 = periodBounds("QUARTERLY", 2026, 3, 7);

    expect(formatDate(q1.startDate)).toBe("2026-07-01");
    expect(formatDate(q1.endDate)).toBe("2026-09-30");
    expect(formatDate(q3.startDate)).toBe("2027-01-01");
    expect(formatDate(q3.endDate)).toBe("2027-03-31");
  });
});

describe("periodBounds — validation", () => {
  it("rejects a sequence outside the kind's range", () => {
    expect(() => periodBounds("QUARTERLY", 2026, 5)).toThrow(TaxError);
    expect(() => periodBounds("QUARTERLY", 2026, 0)).toThrow(TaxError);
    expect(() => periodBounds("MONTHLY", 2026, 13)).toThrow(TaxError);
    expect(() => periodBounds("ANNUAL", 2026, 2)).toThrow(TaxError);
    expect(() => periodBounds("QUARTERLY", 2026, 1.5)).toThrow(TaxError);
  });

  it("rejects an impossible year or fiscal start month", () => {
    expect(() => periodBounds("QUARTERLY", 1800, 1)).toThrow(TaxError);
    expect(() => periodBounds("QUARTERLY", 2026, 1, 13)).toThrow(TaxError);
    expect(() => periodBounds("QUARTERLY", 2026, 1, 0)).toThrow(TaxError);
  });

  it("reports the offending field", () => {
    try {
      periodBounds("QUARTERLY", 2026, 9);
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(TaxError);
      expect((error as TaxError).code).toBe("INVALID_SEQUENCE");
      expect((error as TaxError).field).toBe("sequence");
    }
  });
});

describe("Manila calendar day", () => {
  it("reads the date in UTC+8, not the server's zone", () => {
    expect(manilaCalendarDate(new Date("2026-08-13T20:00:00.000Z"))).toEqual({
      year: 2026,
      month: 8,
      day: 14,
    });
  });

  it("puts a late-evening UTC sale on the next Manila day", () => {
    // 16:00Z is midnight in Manila — the first moment of 1 April.
    expect(formatDate(manilaDate(new Date("2026-03-31T16:00:00.000Z")))).toBe(
      "2026-04-01",
    );
    expect(formatDate(manilaDate(new Date("2026-03-31T15:59:59.999Z")))).toBe(
      "2026-03-31",
    );
  });
});

describe("periodContaining", () => {
  it("finds the calendar quarter of an instant", () => {
    const period = periodContaining("QUARTERLY", new Date("2026-08-13T02:00:00Z"));

    expect(period.year).toBe(2026);
    expect(period.sequence).toBe(3);
    expect(formatDate(period.startDate)).toBe("2026-07-01");
    expect(formatDate(period.endDate)).toBe("2026-09-30");
  });

  it("assigns a sale by its Manila day, not its UTC day", () => {
    // The quarter boundary is the case that matters: get this wrong and a sale
    // is filed in the wrong quarterly return.
    expect(
      periodContaining("QUARTERLY", new Date("2026-03-31T15:59:59Z")).sequence,
    ).toBe(1);
    expect(
      periodContaining("QUARTERLY", new Date("2026-03-31T16:00:00Z")).sequence,
    ).toBe(2);
  });

  it("finds the month and the year", () => {
    const instant = new Date("2026-08-13T02:00:00Z");

    expect(periodContaining("MONTHLY", instant).sequence).toBe(8);
    expect(periodContaining("ANNUAL", instant).sequence).toBe(1);
    expect(periodContaining("ANNUAL", instant).year).toBe(2026);
  });

  it("uses the fiscal year when one is configured", () => {
    // With a July start, August 2026 is month 2 of fiscal 2026, so Q1.
    const period = periodContaining("QUARTERLY", new Date("2026-08-13T02:00:00Z"), 7);

    expect(period.year).toBe(2026);
    expect(period.sequence).toBe(1);

    // February 2026 still belongs to fiscal 2025 (July 2025 - June 2026).
    const earlier = periodContaining("QUARTERLY", new Date("2026-02-13T02:00:00Z"), 7);

    expect(earlier.year).toBe(2025);
    expect(earlier.sequence).toBe(3);
  });
});

describe("percentageTaxDeadline", () => {
  it("is the 25th of the month after the quarter closes (BIR Form 2551Q)", () => {
    const deadlines = [1, 2, 3, 4].map((sequence) =>
      formatDate(
        percentageTaxDeadline(periodBounds("QUARTERLY", 2026, sequence).endDate),
      ),
    );

    expect(deadlines).toEqual([
      "2026-04-25",
      "2026-07-25",
      "2026-10-25",
      "2027-01-25",
    ]);
  });

  it("rolls into the next year for the fourth quarter", () => {
    const q4 = periodBounds("QUARTERLY", 2026, 4);

    expect(percentageTaxDeadline(q4.endDate).getUTCFullYear()).toBe(2027);
  });
});

describe("nextWorkingDay", () => {
  it("moves a Saturday deadline to Monday", () => {
    // 25 April 2026 is a Saturday.
    expect(formatDate(nextWorkingDay(utcDate(2026, 4, 25)))).toBe("2026-04-27");
  });

  it("moves a Sunday deadline to Monday", () => {
    // 25 October 2026 is a Sunday.
    expect(formatDate(nextWorkingDay(utcDate(2026, 10, 25)))).toBe("2026-10-26");
  });

  it("leaves a weekday deadline alone", () => {
    // 25 January 2027 is a Monday.
    expect(formatDate(nextWorkingDay(utcDate(2027, 1, 25)))).toBe("2027-01-25");
  });
});

describe("periodContainsDate", () => {
  it("includes both end dates", () => {
    const q1 = periodBounds("QUARTERLY", 2026, 1);

    expect(periodContainsDate(q1, utcDate(2026, 1, 1))).toBe(true);
    expect(periodContainsDate(q1, utcDate(2026, 3, 31))).toBe(true);
    expect(periodContainsDate(q1, utcDate(2025, 12, 31))).toBe(false);
    expect(periodContainsDate(q1, utcDate(2026, 4, 1))).toBe(false);
  });
});

describe("periodLabel", () => {
  it("labels each kind", () => {
    expect(periodLabel("QUARTERLY", 2026, 1)).toBe("2026 Q1");
    expect(periodLabel("MONTHLY", 2026, 3)).toBe("2026-03");
    expect(periodLabel("ANNUAL", 2026, 1)).toBe("FY2026");
  });
});
