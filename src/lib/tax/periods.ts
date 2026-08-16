import { TaxError } from "./errors";

/**
 * Tax period arithmetic (PROJECT_SPEC.md §31).
 *
 * Every date here is a UTC midnight, matching Prisma's representation of a
 * PostgreSQL `DATE` column. Local-time constructors are avoided entirely —
 * `new Date(2026, 0, 1)` on a UTC+8 server is 2025-12-31T16:00Z, which would
 * file a January transaction under December.
 *
 * The business day is a *Manila* day. Philippine Standard Time is a fixed UTC+8
 * with no daylight saving, so the conversion is an exact offset rather than
 * anything locale-dependent.
 */

export const PERIOD_KINDS = ["MONTHLY", "QUARTERLY", "ANNUAL"] as const;

export type PeriodKind = (typeof PERIOD_KINDS)[number];

/** Fixed UTC+8. No DST has ever applied to Philippine Standard Time. */
const PHT_OFFSET_MS = 8 * 60 * 60 * 1000;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Months covered by one period of each kind. */
const MONTHS_PER_PERIOD: Record<PeriodKind, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  ANNUAL: 12,
};

/** How many periods of each kind fit in a year. */
const PERIODS_PER_YEAR: Record<PeriodKind, number> = {
  MONTHLY: 12,
  QUARTERLY: 4,
  ANNUAL: 1,
};

export type CalendarDate = {
  year: number;
  /** 1-12. */
  month: number;
  /** 1-31. */
  day: number;
};

export type PeriodBounds = {
  startDate: Date;
  /** Inclusive last day of the period. */
  endDate: Date;
};

export type ResolvedPeriod = PeriodBounds & {
  kind: PeriodKind;
  /** For a fiscal year, the calendar year the period's year *starts* in. */
  year: number;
  sequence: number;
};

/** Builds a UTC midnight from calendar parts. `month` is 1-12. */
export function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

/** The calendar date in Manila at the given instant. */
export function manilaCalendarDate(instant: Date): CalendarDate {
  const shifted = new Date(instant.getTime() + PHT_OFFSET_MS);

  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/** The Manila calendar day of an instant, as a UTC midnight. */
export function manilaDate(instant: Date): Date {
  const { year, month, day } = manilaCalendarDate(instant);

  return utcDate(year, month, day);
}

/**
 * The half-open range of **instants** covering a Manila calendar day.
 *
 * `manilaDate` answers "which day is it", as a UTC midnight, which is the right
 * shape for comparing against `@db.Date` columns. It is the wrong shape for
 * comparing against a timestamp: a sale rung up at 01:00 on the 17th in Manila
 * happened at 17:00 UTC on the 16th, so a range built from UTC midnights would
 * file it under the wrong day — and the till would not reconcile.
 */
export function manilaDayRange(instant: Date): { start: Date; end: Date } {
  const start = new Date(manilaDate(instant).getTime() - PHT_OFFSET_MS);

  return { start, end: new Date(start.getTime() + MS_PER_DAY) };
}

/** Adds whole months to a year/month pair, rolling the year over. */
function addMonths(
  year: number,
  month: number,
  count: number,
): { year: number; month: number } {
  const zeroBased = year * 12 + (month - 1) + count;

  return {
    year: Math.floor(zeroBased / 12),
    month: (zeroBased % 12) + 1,
  };
}

function assertYear(year: number): void {
  if (!Number.isInteger(year) || year < 1900 || year > 2999) {
    throw new TaxError("INVALID_YEAR", `Not a usable year: ${year}.`, "year");
  }
}

function assertMonth(month: number, field = "fiscalYearStartMonth"): void {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new TaxError("INVALID_MONTH", `Not a month: ${month}.`, field);
  }
}

function assertSequence(kind: PeriodKind, sequence: number): void {
  const max = PERIODS_PER_YEAR[kind];

  if (!Number.isInteger(sequence) || sequence < 1 || sequence > max) {
    throw new TaxError(
      "INVALID_SEQUENCE",
      `A ${kind} period's sequence must be between 1 and ${max}, got ${sequence}.`,
      "sequence",
    );
  }
}

/**
 * First and last day of a period.
 *
 * `year` identifies the *accounting* year. Under a fiscal year starting in July,
 * year 2026 sequence 1 is 1 July 2026 to 30 September 2026, and the year ends
 * on 30 June 2027.
 */
export function periodBounds(
  kind: PeriodKind,
  year: number,
  sequence: number,
  fiscalYearStartMonth = 1,
): PeriodBounds {
  assertYear(year);
  assertMonth(fiscalYearStartMonth);
  assertSequence(kind, sequence);

  const months = MONTHS_PER_PERIOD[kind];
  const start = addMonths(year, fiscalYearStartMonth, (sequence - 1) * months);
  const afterEnd = addMonths(start.year, start.month, months);

  const startDate = utcDate(start.year, start.month, 1);
  // The day before the next period begins. Safe in UTC, where every day is
  // exactly 24 hours.
  const endDate = new Date(
    utcDate(afterEnd.year, afterEnd.month, 1).getTime() - MS_PER_DAY,
  );

  return { startDate, endDate };
}

/** The period of the given kind containing an instant. */
export function periodContaining(
  kind: PeriodKind,
  instant: Date,
  fiscalYearStartMonth = 1,
): ResolvedPeriod {
  assertMonth(fiscalYearStartMonth);

  const { year, month } = manilaCalendarDate(instant);

  // Months elapsed since the start of accounting year zero.
  const elapsed = year * 12 + (month - 1) - (fiscalYearStartMonth - 1);
  const accountingYear = Math.floor(elapsed / 12);
  const monthInYear = elapsed - accountingYear * 12;
  const sequence = Math.floor(monthInYear / MONTHS_PER_PERIOD[kind]) + 1;

  return {
    kind,
    year: accountingYear,
    sequence,
    ...periodBounds(kind, accountingYear, sequence, fiscalYearStartMonth),
  };
}

/** `true` when the date falls within the period, inclusive of both ends. */
export function periodContainsDate(bounds: PeriodBounds, date: Date): boolean {
  return (
    date.getTime() >= bounds.startDate.getTime() &&
    date.getTime() <= bounds.endDate.getTime()
  );
}

/**
 * Statutory deadline for the quarterly percentage tax return (BIR Form 2551Q):
 * the 25th day of the month following the close of the quarter.
 *
 * This is the date the law states. It is NOT adjusted for weekends or holidays
 * — see `nextWorkingDay`.
 */
export function percentageTaxDeadline(quarterEnd: Date): Date {
  const next = addMonths(
    quarterEnd.getUTCFullYear(),
    quarterEnd.getUTCMonth() + 1,
    1,
  );

  return utcDate(next.year, next.month, 25);
}

/**
 * Moves a date off a Saturday or Sunday.
 *
 * A BIR deadline falling on a weekend or declared holiday moves to the next
 * working day. Declared holidays are NOT handled here — the Philippines
 * proclaims them annually and no calendar is loaded — so treat the result as
 * "the earliest it can be", and check the BIR calendar before relying on it.
 */
export function nextWorkingDay(date: Date): Date {
  const day = date.getUTCDay();

  if (day === 6) {
    return new Date(date.getTime() + 2 * MS_PER_DAY);
  }

  if (day === 0) {
    return new Date(date.getTime() + MS_PER_DAY);
  }

  return date;
}

/** `YYYY-MM-DD` for a UTC-midnight date. */
export function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Human label for a period: `2026 Q1`, `2026-01`, `FY2026`. */
export function periodLabel(
  kind: PeriodKind,
  year: number,
  sequence: number,
): string {
  switch (kind) {
    case "QUARTERLY":
      return `${year} Q${sequence}`;
    case "MONTHLY":
      return `${year}-${String(sequence).padStart(2, "0")}`;
    case "ANNUAL":
      return `FY${year}`;
    default: {
      const unknown: never = kind;
      throw new TaxError("INVALID_SEQUENCE", `Unknown period kind: ${String(unknown)}.`);
    }
  }
}
