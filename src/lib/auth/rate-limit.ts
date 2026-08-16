/**
 * Sign-in throttling (CLAUDE.md — "rate limiting where appropriate").
 *
 * Pure: the caller supplies the timestamps of the recent failed attempts and
 * the current time, and this decides whether another is allowed. No storage, no
 * clock, so every boundary is testable.
 *
 * **Counted per identity, not per process.** An in-memory counter resets on
 * every deploy and is useless behind more than one instance; the failures are
 * read from the audit trail instead, which is written anyway and survives both.
 */

/** How far back failures are counted. */
export const SIGN_IN_WINDOW_MS = 15 * 60 * 1000;

/** Failures allowed inside that window before the door closes. */
export const SIGN_IN_MAX_FAILURES = 5;

export type Throttle = {
  allowed: boolean;
  /** Attempts left before the door closes. Zero when it already has. */
  remaining: number;
  /** Milliseconds until the next attempt is allowed. Zero when it is. */
  retryAfterMs: number;
};

/**
 * Decides whether another sign-in attempt is allowed.
 *
 * A fixed window anchored on the *oldest* failure still counted: once the
 * threshold is reached the identity waits until that failure ages out, rather
 * than until the most recent one does. Anchoring on the newest would let an
 * attacker hold the door shut on someone else's account indefinitely by
 * failing once every few minutes.
 */
export function evaluateAttempts(
  failures: readonly Date[],
  now: Date,
  windowMs: number = SIGN_IN_WINDOW_MS,
  maxFailures: number = SIGN_IN_MAX_FAILURES,
): Throttle {
  const cutoff = now.getTime() - windowMs;
  const recent = failures
    .map((failure) => failure.getTime())
    .filter((time) => time > cutoff)
    .sort((a, b) => a - b);

  if (recent.length < maxFailures) {
    return {
      allowed: true,
      remaining: maxFailures - recent.length,
      retryAfterMs: 0,
    };
  }

  const oldest = recent[0] ?? now.getTime();
  const retryAfterMs = Math.max(0, oldest + windowMs - now.getTime());

  return { allowed: retryAfterMs === 0, remaining: 0, retryAfterMs };
}

/** "in 2 minutes", "in 45 seconds" — for the message shown to the user. */
export function describeRetry(retryAfterMs: number): string {
  const seconds = Math.ceil(retryAfterMs / 1000);

  if (seconds <= 90) {
    return `${seconds} second${seconds === 1 ? "" : "s"}`;
  }

  const minutes = Math.ceil(seconds / 60);

  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}
