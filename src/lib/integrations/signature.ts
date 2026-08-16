import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Webhook signature verification.
 *
 * A webhook is the one place this system accepts a *price* from outside itself,
 * so the signature is what separates a marketplace from anyone who found the
 * URL. Everything downstream treats a verified payload as authoritative, which
 * is only safe because nothing unverified gets that far.
 *
 * HMAC-SHA256 over the raw request body — the raw bytes, never a re-serialised
 * object: `JSON.parse` followed by `JSON.stringify` reorders keys and drops
 * whitespace, and the signature is over what was sent, not over what it means.
 */

export type SignatureResult =
  | { valid: true }
  | { valid: false; reason: "NOT_CONFIGURED" | "MISSING" | "MISMATCH" };

/**
 * Checks a signature against the shared secret.
 *
 * Compared in constant time. A plain `===` on two hex strings leaks how many
 * leading characters matched, which is enough to forge one byte at a time.
 */
export function verifySignature(
  secret: string | null,
  rawBody: string,
  provided: string | null,
): SignatureResult {
  if (secret === null || secret === "") {
    // No secret means nothing can be verified, and an unverifiable payload is
    // refused rather than trusted.
    return { valid: false, reason: "NOT_CONFIGURED" };
  }

  if (provided === null || provided.trim() === "") {
    return { valid: false, reason: "MISSING" };
  }

  const expected = sign(secret, rawBody);
  const given = normalise(provided);

  const expectedBytes = Buffer.from(expected, "utf8");
  const givenBytes = Buffer.from(given, "utf8");

  // `timingSafeEqual` throws on a length mismatch, which would itself be a
  // timing signal — so length is checked first and both paths cost the same.
  if (expectedBytes.length !== givenBytes.length) {
    return { valid: false, reason: "MISMATCH" };
  }

  return timingSafeEqual(expectedBytes, givenBytes)
    ? { valid: true }
    : { valid: false, reason: "MISMATCH" };
}

/** The signature this system expects for a body. Exposed for tests and docs. */
export function sign(secret: string, rawBody: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

/** Accepts `sha256=<hex>` as well as a bare hex digest. */
function normalise(provided: string): string {
  const trimmed = provided.trim();

  return trimmed.startsWith("sha256=") ? trimmed.slice(7) : trimmed;
}
