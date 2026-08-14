import { Prisma } from "@/generated/prisma/client";

/**
 * Decimal-safe money primitives (CLAUDE.md — "Money").
 *
 * Every authoritative peso amount in this application flows through here.
 * `Prisma.Decimal` is decimal.js, so arithmetic is exact base-10 — the failures
 * demonstrated in `tests/unit/decimal.test.ts` cannot happen.
 *
 * This module deliberately contains no domain logic and throws no domain
 * errors: `parseDecimal` returns `null` on bad input so each caller can raise
 * the error type its own layer uses (see `PricingError`).
 */

/** Anything accepted where a decimal is required. */
export type DecimalInput = string | number | Prisma.Decimal;

/** Centavos. All monetary results are rounded to this scale. */
export const MONEY_SCALE = 2;

/**
 * Commercial rounding (half away from zero). This is decimal.js's default, but
 * it is passed explicitly so a future global `Decimal.set()` anywhere in the
 * codebase cannot silently change how money rounds.
 */
export const MONEY_ROUNDING = Prisma.Decimal.ROUND_HALF_UP;

/** Scale used when reporting non-money quantities (sq.ft., hours, metres). */
export const UNIT_SCALE = 4;

/**
 * Converts input to a Decimal, or returns `null` when the value cannot be a
 * number at all (`"abc"`, `NaN`, `Infinity`).
 *
 * Prefer strings for money. A `number` is converted via its shortest decimal
 * representation, so a literal like `150.25` is exact — but a value that was
 * *computed* in floating point (`0.1 + 0.2`) is already wrong before it
 * arrives here.
 */
export function parseDecimal(value: DecimalInput): Prisma.Decimal | null {
  let decimal: Prisma.Decimal;

  try {
    decimal = new Prisma.Decimal(value);
  } catch {
    return null;
  }

  return decimal.isFinite() ? decimal : null;
}

/** Rounds to centavos. Use on every value that will be stored or displayed. */
export function roundMoney(value: Prisma.Decimal): Prisma.Decimal {
  return value.toDecimalPlaces(MONEY_SCALE, MONEY_ROUNDING);
}

/** Exact sum. Returns 0 for an empty list. */
export function sumMoney(values: readonly Prisma.Decimal[]): Prisma.Decimal {
  return values.reduce(
    (total, value) => total.plus(value),
    new Prisma.Decimal(0),
  );
}

/** `true` when the value has no fractional part. */
export function isWholeNumber(value: Prisma.Decimal): boolean {
  return value.isInteger();
}

/**
 * Formats a peso amount for receipts, quotes and audit trails:
 * `1800` → `₱1,800.00`, `-360.5` → `-₱360.50`.
 *
 * Grouping is done by hand rather than with `Intl.NumberFormat` because these
 * strings are persisted in audit records — they must not vary with the server's
 * locale or ICU version.
 */
export function formatPeso(value: Prisma.Decimal): string {
  const [whole = "0", fraction = "00"] = roundMoney(value)
    .abs()
    .toFixed(MONEY_SCALE)
    .split(".");

  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const sign = roundMoney(value).isNegative() ? "-" : "";

  return `${sign}₱${grouped}.${fraction}`;
}

/**
 * Formats a non-money quantity compactly: `12` → `"12"`, `12.5000` → `"12.5"`.
 *
 * `toFixed()` without arguments is used instead of `toString()` so large or
 * tiny values never come out in exponential notation.
 */
export function formatUnits(value: Prisma.Decimal): string {
  return value.toDecimalPlaces(UNIT_SCALE, MONEY_ROUNDING).toFixed();
}
