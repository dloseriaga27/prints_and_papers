import "server-only";

import { recordAuditEvent } from "@/lib/audit/audit";
import { prisma } from "@/lib/db/prisma";

import { evaluateAttempts, SIGN_IN_WINDOW_MS, type Throttle } from "./rate-limit";

/**
 * The sign-in trail, and the throttle that reads it.
 *
 * Every attempt is audited — a system that records who changed a price but not
 * who logged in has an incomplete answer to "who did this". The failures double
 * as the rate limiter's storage: they are written anyway, they survive a deploy,
 * and they are shared across instances, which an in-memory counter is not.
 *
 * The audited entity is the **email that was typed**, not a user id: a failure
 * against an address with no account is exactly the event worth recording, and
 * there is no user to attribute it to.
 */

const SIGN_IN_ENTITY = "SignIn";

/** Lower-cased and trimmed, so `Admin@X` and `admin@x ` throttle together. */
export function identityOf(email: string): string {
  return email.trim().toLowerCase();
}

export type AttemptContext = {
  ipAddress?: string | null;
  userAgent?: string | null;
};

export async function recordSignInSuccess(
  email: string,
  userId: string,
  context: AttemptContext = {},
): Promise<void> {
  await recordAuditEvent({
    action: "USER_SIGNED_IN",
    entityType: SIGN_IN_ENTITY,
    entityId: identityOf(email),
    userId,
    // Never the password, and `redactSensitive` runs over this regardless.
    newValues: { email: identityOf(email) },
    ipAddress: context.ipAddress ?? null,
    userAgent: context.userAgent ?? null,
  });
}

/**
 * Records a failure.
 *
 * `reason` is for the operator reading the log, never for the browser: the
 * sign-in response stays deliberately generic so it cannot be used to discover
 * which addresses have accounts.
 */
export async function recordSignInFailure(
  email: string,
  reason: "NO_SUCH_USER" | "WRONG_PASSWORD" | "INACTIVE" | "THROTTLED",
  context: AttemptContext = {},
): Promise<void> {
  await recordAuditEvent({
    action: "USER_SIGN_IN_FAILED",
    entityType: SIGN_IN_ENTITY,
    entityId: identityOf(email),
    userId: null,
    newValues: { email: identityOf(email), reason },
    ipAddress: context.ipAddress ?? null,
    userAgent: context.userAgent ?? null,
  });
}

/**
 * How throttled this identity is right now.
 *
 * Failures are counted only since the last *successful* sign-in: getting in
 * clears the slate, which is what makes a legitimate user who mistyped their
 * password twice and then succeeded not carry those attempts around all day.
 * The audit table is append-only, so this is a read, never a delete.
 */
export async function checkSignInThrottle(
  email: string,
  now: Date = new Date(),
): Promise<Throttle> {
  const identity = identityOf(email);
  const since = new Date(now.getTime() - SIGN_IN_WINDOW_MS);

  const lastSuccess = await prisma.auditLog.findFirst({
    where: {
      action: "USER_SIGNED_IN",
      entityType: SIGN_IN_ENTITY,
      entityId: identity,
      createdAt: { gte: since },
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  const failures = await prisma.auditLog.findMany({
    where: {
      action: "USER_SIGN_IN_FAILED",
      entityType: SIGN_IN_ENTITY,
      entityId: identity,
      createdAt: {
        gte: lastSuccess === null ? since : lastSuccess.createdAt,
      },
    },
    orderBy: { createdAt: "desc" },
    // Bounded: the throttle only needs to know it is over the threshold.
    take: 50,
    select: { createdAt: true },
  });

  return evaluateAttempts(
    failures.map((failure) => failure.createdAt),
    now,
  );
}
