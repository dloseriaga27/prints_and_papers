/**
 * Resolution of effective-dated records.
 *
 * Used for anything whose past values must stay reproducible: tax
 * configurations, tax rates, catalogue prices. A report for a past period must
 * resolve the value that was in force *then*, which is the whole reason these
 * records are versioned rather than mutated (CLAUDE.md — historically
 * reproducible tax settings; PROJECT_SPEC.md §6 — changing a catalogue price
 * must not modify existing orders).
 *
 * Pure, so the same rules are used by the database layer, by reports and by
 * tests.
 *
 * Ranges are half-open: `effectiveFrom` is included, `effectiveTo` is the first
 * day NOT covered, and `null` means "still in force". Half-open is what makes a
 * change-over unambiguous — the old row ends on the same date the new one
 * begins, with no shared day and no gap.
 */

export const EFFECTIVE_DATING_ERROR_CODES = [
  "OVERLAPPING_EFFECTIVE_RANGE",
  "INVALID_EFFECTIVE_RANGE",
] as const;

export type EffectiveDatingErrorCode =
  (typeof EFFECTIVE_DATING_ERROR_CODES)[number];

/** Raised when a set of effective-dated records would become inconsistent. */
export class EffectiveDatingError extends Error {
  readonly code: EffectiveDatingErrorCode;
  readonly field: string | undefined;

  constructor(
    code: EffectiveDatingErrorCode,
    message: string,
    field?: string,
  ) {
    super(message);
    this.name = "EffectiveDatingError";
    this.code = code;
    this.field = field;
  }
}

export type EffectiveDated = {
  effectiveFrom: Date;
  effectiveTo: Date | null;
};

/** `true` when `at` falls inside the record's half-open range. */
export function coversDate(record: EffectiveDated, at: Date): boolean {
  if (at.getTime() < record.effectiveFrom.getTime()) {
    return false;
  }

  return (
    record.effectiveTo === null || at.getTime() < record.effectiveTo.getTime()
  );
}

/**
 * The single record in force on `at`, or `null` if none is.
 *
 * Throws if more than one record matches: overlapping ranges mean a past report
 * could be computed two different ways, and picking one silently would hide
 * that. Callers that want a lenient read should validate on write instead.
 */
export function resolveEffective<T extends EffectiveDated>(
  records: readonly T[],
  at: Date,
): T | null {
  const matches = records.filter((record) => coversDate(record, at));

  if (matches.length > 1) {
    throw new EffectiveDatingError(
      "OVERLAPPING_EFFECTIVE_RANGE",
      `${matches.length} records are in force on ${at.toISOString().slice(0, 10)}; ranges must not overlap.`,
    );
  }

  return matches[0] ?? null;
}

/** Every pair of records whose ranges overlap. Empty when the set is sound. */
export function findOverlaps<T extends EffectiveDated>(
  records: readonly T[],
): [T, T][] {
  const sorted = [...records].sort(
    (a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime(),
  );

  const overlaps: [T, T][] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const earlier = sorted[i];

    if (earlier === undefined) {
      continue;
    }

    for (let j = i + 1; j < sorted.length; j += 1) {
      const later = sorted[j];

      if (later === undefined) {
        continue;
      }

      // Sorted by start, so `later` starts at or after `earlier`. They overlap
      // unless `earlier` has already ended by the time `later` begins.
      const earlierEndsFirst =
        earlier.effectiveTo !== null &&
        earlier.effectiveTo.getTime() <= later.effectiveFrom.getTime();

      if (!earlierEndsFirst) {
        overlaps.push([earlier, later]);
      }
    }
  }

  return overlaps;
}

/** Validates a single range in isolation. */
export function assertValidRange(record: EffectiveDated, field = "effectiveTo"): void {
  if (
    record.effectiveTo !== null &&
    record.effectiveTo.getTime() <= record.effectiveFrom.getTime()
  ) {
    throw new EffectiveDatingError(
      "INVALID_EFFECTIVE_RANGE",
      "effectiveTo must be later than effectiveFrom.",
      field,
    );
  }
}

/**
 * Closes the currently-open record so a new version can start on `from`.
 *
 * Returns the patch to apply to the open record, or `null` when nothing is
 * open. Keeping this pure means the write path in the database layer is a
 * two-statement transaction with no date arithmetic of its own.
 */
export function supersedePatch<T extends EffectiveDated>(
  records: readonly T[],
  from: Date,
): { record: T; effectiveTo: Date } | null {
  const open = records.filter((record) => record.effectiveTo === null);

  if (open.length > 1) {
    throw new EffectiveDatingError(
      "OVERLAPPING_EFFECTIVE_RANGE",
      `${open.length} records are open-ended; at most one may be.`,
    );
  }

  const current = open[0];

  if (current === undefined) {
    return null;
  }

  if (from.getTime() <= current.effectiveFrom.getTime()) {
    throw new EffectiveDatingError(
      "INVALID_EFFECTIVE_RANGE",
      "A new version must start after the version it supersedes.",
      "effectiveFrom",
    );
  }

  return { record: current, effectiveTo: from };
}
