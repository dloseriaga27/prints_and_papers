import { describe, expect, it } from "vitest";

import {
  describeRetry,
  evaluateAttempts,
  SIGN_IN_MAX_FAILURES,
  SIGN_IN_WINDOW_MS,
} from "./rate-limit";

/** Sign-in throttling. The boundaries are the whole point. */

const NOW = new Date("2026-08-16T12:00:00.000Z");

/** `n` failures, each `minutesAgo` before now. */
function failuresAt(...minutesAgo: number[]): Date[] {
  return minutesAgo.map(
    (minutes) => new Date(NOW.getTime() - minutes * 60 * 1000),
  );
}

describe("evaluateAttempts", () => {
  it("allows an attempt with no history", () => {
    const throttle = evaluateAttempts([], NOW);

    expect(throttle.allowed).toBe(true);
    expect(throttle.remaining).toBe(SIGN_IN_MAX_FAILURES);
    expect(throttle.retryAfterMs).toBe(0);
  });

  it("counts down as failures accumulate", () => {
    expect(evaluateAttempts(failuresAt(1, 2, 3), NOW).remaining).toBe(2);
  });

  it("closes the door at the threshold", () => {
    const throttle = evaluateAttempts(failuresAt(1, 2, 3, 4, 5), NOW);

    expect(throttle.allowed).toBe(false);
    expect(throttle.remaining).toBe(0);
    expect(throttle.retryAfterMs).toBeGreaterThan(0);
  });

  it("ignores failures older than the window", () => {
    // Five failures, but all of them stale.
    const stale = failuresAt(20, 21, 22, 23, 24);

    expect(evaluateAttempts(stale, NOW).allowed).toBe(true);
  });

  it("counts only the failures still inside the window", () => {
    const mixed = failuresAt(20, 21, 1, 2, 3);

    expect(evaluateAttempts(mixed, NOW).remaining).toBe(2);
  });

  it("waits for the oldest counted failure to age out, not the newest", () => {
    // Anchoring on the newest would let an attacker hold someone else's
    // account shut for ever by failing once every few minutes.
    const throttle = evaluateAttempts(failuresAt(14, 3, 2, 1, 0), NOW);

    // The oldest is 14 minutes old, so roughly a minute remains.
    expect(Math.round(throttle.retryAfterMs / 1000)).toBe(60);
  });

  it("reopens once the oldest failure ages out", () => {
    const failures = failuresAt(15.1, 14, 13, 12, 11);
    const throttle = evaluateAttempts(failures, NOW);

    // Only four are still counted, so another attempt is allowed.
    expect(throttle.allowed).toBe(true);
    expect(throttle.remaining).toBe(1);
  });

  it("treats the window edge as expired", () => {
    const onTheEdge = [new Date(NOW.getTime() - SIGN_IN_WINDOW_MS)];

    expect(evaluateAttempts(onTheEdge, NOW).remaining).toBe(
      SIGN_IN_MAX_FAILURES,
    );
  });

  it("does not care what order the failures arrive in", () => {
    const forwards = evaluateAttempts(failuresAt(1, 2, 3, 4, 5), NOW);
    const backwards = evaluateAttempts(failuresAt(5, 4, 3, 2, 1), NOW);

    expect(backwards.retryAfterMs).toBe(forwards.retryAfterMs);
  });

  it("honours a custom window and threshold", () => {
    // Two failures inside a one-minute window, against a threshold of two.
    expect(evaluateAttempts(failuresAt(0.2, 0.5), NOW, 60_000, 2).allowed).toBe(
      false,
    );

    // The same two failures are stale against that shorter window once they
    // are older than a minute.
    expect(evaluateAttempts(failuresAt(1, 2), NOW, 60_000, 2).allowed).toBe(
      true,
    );
  });

  it("stays shut while failures keep arriving", () => {
    // Ten failures inside the window is still just "shut".
    const throttle = evaluateAttempts(
      failuresAt(1, 2, 3, 4, 5, 6, 7, 8, 9, 10),
      NOW,
    );

    expect(throttle.allowed).toBe(false);
    expect(throttle.remaining).toBe(0);
  });
});

describe("describeRetry", () => {
  it("counts in seconds when it is soon", () => {
    expect(describeRetry(1000)).toBe("1 second");
    expect(describeRetry(45_000)).toBe("45 seconds");
  });

  it("counts in minutes when it is not", () => {
    expect(describeRetry(120_000)).toBe("2 minutes");
    expect(describeRetry(15 * 60 * 1000)).toBe("15 minutes");
  });

  it("rounds up rather than promising an early return", () => {
    expect(describeRetry(1500)).toBe("2 seconds");
    expect(describeRetry(91_000)).toBe("2 minutes");
  });
});
