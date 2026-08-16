import {
  manilaCalendarDate,
  periodContaining,
  type PeriodKind,
} from "@/lib/tax/periods";

/**
 * The window a report covers.
 *
 * Pure, and Manila-correct. Every timestamp in this system is a real instant,
 * and the business day runs UTC+8 — a sale rung up at 20:00 on the 31st Manila
 * time is 12:00 UTC on the 31st, but one at 01:00 on the 1st is 17:00 UTC on
 * the 31st. A month boundary built from UTC midnights would file that second
 * sale in the wrong month, which is the kind of error nobody finds until a
 * return has already been filed.
 */

const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const REPORT_PERIODS = ["DAY", "MONTH", "QUARTER", "YEAR"] as const;

export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export const REPORT_PERIOD_LABELS: Record<ReportPeriod, string> = {
  DAY: "Day",
  MONTH: "Month",
  QUARTER: "Quarter",
  YEAR: "Year",
};

export type ReportRange = {
  period: ReportPeriod;
  /** First instant covered. */
  start: Date;
  /** First instant *not* covered — half-open, like every range here. */
  end: Date;
  /** `YYYY-MM-DD` of the first Manila day covered. */
  startDate: string;
  /** `YYYY-MM-DD` of the last Manila day covered. */
  endDate: string;
  /** Human label: `2026-08-16`, `August 2026`, `2026 Q3`, `2026`. */
  label: string;
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** A Manila calendar day as the instant it begins. */
function manilaDayStart(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day) - PHT_OFFSET_MS);
}

function isoDay(instant: Date): string {
  const { year, month, day } = manilaCalendarDate(instant);

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Maps a report period onto the tax period of the same length. */
const AS_TAX_PERIOD: Record<
  Exclude<ReportPeriod, "DAY">,
  PeriodKind
> = {
  MONTH: "MONTHLY",
  QUARTER: "QUARTERLY",
  YEAR: "ANNUAL",
};

/**
 * The range covering `on`, for the given period.
 *
 * Month, quarter and year defer to `periodContaining`, so a report and a tax
 * return for the same quarter always cover exactly the same days — including
 * under a fiscal year that does not start in January.
 */
export function resolveRange(
  period: ReportPeriod,
  on: Date,
  fiscalYearStartMonth = 1,
): ReportRange {
  if (period === "DAY") {
    const { year, month, day } = manilaCalendarDate(on);
    const start = manilaDayStart(year, month, day);

    return {
      period,
      start,
      end: new Date(start.getTime() + MS_PER_DAY),
      startDate: isoDay(start),
      endDate: isoDay(start),
      label: isoDay(start),
    };
  }

  const resolved = periodContaining(
    AS_TAX_PERIOD[period],
    on,
    fiscalYearStartMonth,
  );

  // `periodBounds` returns UTC midnights standing for Manila calendar days, and
  // `endDate` is the inclusive last day — so the exclusive end is the instant
  // the following day begins.
  const first = manilaCalendarDate(resolved.startDate);
  const last = manilaCalendarDate(resolved.endDate);

  const start = manilaDayStart(first.year, first.month, first.day);
  const end = new Date(
    manilaDayStart(last.year, last.month, last.day).getTime() + MS_PER_DAY,
  );

  return {
    period,
    start,
    end,
    startDate: isoDay(start),
    endDate: isoDay(new Date(end.getTime() - MS_PER_DAY)),
    label: labelFor(period, resolved.year, resolved.sequence, first.month, first.year),
  };
}

function labelFor(
  period: Exclude<ReportPeriod, "DAY">,
  year: number,
  sequence: number,
  startMonth: number,
  startYear: number,
): string {
  switch (period) {
    case "MONTH":
      return `${MONTH_NAMES[startMonth - 1] ?? startMonth} ${startYear}`;
    case "QUARTER":
      return `${year} Q${sequence}`;
    case "YEAR":
      return String(year);
  }
}

/** The same period, shifted by `steps`. Drives the previous/next controls. */
export function shiftRange(
  range: ReportRange,
  steps: number,
  fiscalYearStartMonth = 1,
): ReportRange {
  if (range.period === "DAY") {
    return resolveRange(
      "DAY",
      new Date(range.start.getTime() + steps * MS_PER_DAY),
      fiscalYearStartMonth,
    );
  }

  // Land squarely inside the neighbouring period rather than on its boundary:
  // stepping by a fixed number of days would drift across months of unequal
  // length.
  const months = range.period === "MONTH" ? 1 : range.period === "QUARTER" ? 3 : 12;
  const { year, month } = manilaCalendarDate(range.start);
  const shifted = year * 12 + (month - 1) + steps * months;

  return resolveRange(
    range.period,
    manilaDayStart(Math.floor(shifted / 12), (shifted % 12) + 1, 15),
    fiscalYearStartMonth,
  );
}

/** Parses `?period=&on=` into a range, falling back to today's month. */
export function parseRangeParams(
  raw: Record<string, string | string[] | undefined>,
  now: Date,
  fiscalYearStartMonth = 1,
): ReportRange {
  const value = (key: string): string | undefined => {
    const found = raw[key];

    return Array.isArray(found) ? found[0] : found;
  };

  const period = value("period");
  const on = value("on");

  const resolvedPeriod: ReportPeriod =
    period !== undefined && (REPORT_PERIODS as readonly string[]).includes(period)
      ? (period as ReportPeriod)
      : "MONTH";

  const at =
    on !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(on)
      ? new Date(`${on}T00:00:00.000+08:00`)
      : now;

  return resolveRange(
    resolvedPeriod,
    Number.isNaN(at.getTime()) ? now : at,
    fiscalYearStartMonth,
  );
}
