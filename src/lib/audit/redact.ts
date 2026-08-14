import { Prisma } from "@/generated/prisma/client";

/**
 * Redaction for audit payloads (CLAUDE.md — "Do not log passwords, API keys,
 * tokens or other secrets").
 *
 * Applied to every value written to `AuditLog`, so a careless caller that passes
 * a whole user row cannot leak `passwordHash` into a table that is, by design,
 * append-only and widely readable.
 *
 * Pure, so the rules are unit-testable without a database.
 */

export const REDACTED = "[REDACTED]";

/** Substring match, case-insensitive, on the *key* — not the value. */
const SENSITIVE_KEY = /pass|secret|token|apikey|api_key|credential|hash|salt|otp|\bpin\b|cvv|authorization|cookie|session|privatekey|private_key/i;

/** Guards against pathological payloads. Deeper values are summarised. */
const MAX_DEPTH = 8;

export type AuditValue =
  | string
  | number
  | boolean
  | null
  | AuditValue[]
  | { [key: string]: AuditValue };

/** `true` when a field name looks like a secret. */
export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}

/**
 * Converts a value to something JSON-safe, replacing sensitive fields with
 * `[REDACTED]`.
 *
 * Types that JSON cannot represent are converted rather than dropped, because
 * an audit record that silently omits a field is worse than one that says the
 * field was a function.
 */
export function redactSensitive(value: unknown): AuditValue {
  return walk(value, 0, new WeakSet());
}

function walk(value: unknown, depth: number, seen: WeakSet<object>): AuditValue {
  if (value === null || value === undefined) {
    return null;
  }

  switch (typeof value) {
    case "string":
    case "boolean":
      return value;
    case "number":
      return Number.isFinite(value) ? value : String(value);
    case "bigint":
      return value.toString();
    case "function":
      return "[function]";
    case "symbol":
      return value.toString();
    default:
      break;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  // Money must be recorded exactly, so a Decimal becomes its digits, never a
  // lossy float. The scale is not padded — `toFixed()` with no argument gives
  // the exact value in plain (never exponential) notation, and formatting is the
  // reader's job.
  if (value instanceof Prisma.Decimal) {
    return value.toFixed();
  }

  if (value instanceof Error) {
    return `${value.name}: ${value.message}`;
  }

  if (typeof value !== "object") {
    return String(value);
  }

  if (seen.has(value)) {
    return "[circular]";
  }

  if (depth >= MAX_DEPTH) {
    return "[truncated]";
  }

  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => walk(item, depth + 1, seen));
  }

  const result: { [key: string]: AuditValue } = {};

  for (const [key, item] of Object.entries(value)) {
    result[key] = isSensitiveKey(key) ? REDACTED : walk(item, depth + 1, seen);
  }

  return result;
}
