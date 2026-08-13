import { compare, hash, truncates } from "bcryptjs";

/**
 * Password hashing.
 *
 * Deliberately NOT marked `server-only`: these are pure functions over their
 * arguments, they hold no secrets, and the seed script and unit tests need to
 * import them outside a React Server Component context. Modules that touch
 * secrets or the database (`lib/env`, `lib/db/prisma`, `lib/auth/dal`) carry
 * the marker instead.
 *
 * bcrypt silently ignores everything past 72 bytes, so a 200-character
 * passphrase would be no stronger than its first 72 bytes — and two different
 * long passwords could both authenticate. bcryptjs 3 exposes `truncates()` to
 * detect this; we reject rather than silently weaken.
 */

/** Cost factor. Raise as hardware improves; existing hashes stay verifiable. */
const BCRYPT_COST = 12;

/** bcrypt's hard limit, in bytes (not characters — UTF-8 multibyte counts more). */
export const MAX_PASSWORD_BYTES = 72;

export class PasswordTooLongError extends Error {
  constructor() {
    super(
      `Password exceeds ${MAX_PASSWORD_BYTES} bytes, which bcrypt would silently truncate.`,
    );
    this.name = "PasswordTooLongError";
  }
}

export async function hashPassword(plainText: string): Promise<string> {
  if (truncates(plainText)) {
    throw new PasswordTooLongError();
  }

  return hash(plainText, BCRYPT_COST);
}

/**
 * Verify a password against a stored hash.
 *
 * Returns false rather than throwing on a malformed hash, so a corrupted row
 * denies access instead of leaking a distinguishable error to the caller.
 */
export async function verifyPassword(
  plainText: string,
  passwordHash: string,
): Promise<boolean> {
  try {
    return await compare(plainText, passwordHash);
  } catch {
    return false;
  }
}
