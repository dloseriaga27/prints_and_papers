import { describe, expect, it } from "vitest";

import {
  MAX_PASSWORD_BYTES,
  PasswordTooLongError,
  hashPassword,
  verifyPassword,
} from "@/lib/auth/password";

// bcrypt at cost 12 is intentionally slow; give these room.
const HASH_TIMEOUT_MS = 20_000;

describe("password hashing", () => {
  it(
    "produces a bcrypt hash that verifies",
    async () => {
      const hash = await hashPassword("correct horse battery staple");

      expect(hash).toMatch(/^\$2[aby]\$\d{2}\$/);
      await expect(
        verifyPassword("correct horse battery staple", hash),
      ).resolves.toBe(true);
    },
    HASH_TIMEOUT_MS,
  );

  it(
    "rejects a wrong password",
    async () => {
      const hash = await hashPassword("correct horse battery staple");

      await expect(verifyPassword("wrong password", hash)).resolves.toBe(false);
    },
    HASH_TIMEOUT_MS,
  );

  it(
    "salts: the same password hashes differently each time",
    async () => {
      const [first, second] = await Promise.all([
        hashPassword("same password"),
        hashPassword("same password"),
      ]);

      expect(first).not.toBe(second);
      await expect(verifyPassword("same password", first)).resolves.toBe(true);
      await expect(verifyPassword("same password", second)).resolves.toBe(true);
    },
    HASH_TIMEOUT_MS,
  );

  it(
    "refuses passwords bcrypt would silently truncate",
    async () => {
      // Two distinct passwords sharing their first 72 bytes would otherwise
      // both authenticate against either hash.
      const tooLong = "a".repeat(MAX_PASSWORD_BYTES + 1);

      await expect(hashPassword(tooLong)).rejects.toBeInstanceOf(
        PasswordTooLongError,
      );
    },
    HASH_TIMEOUT_MS,
  );

  it(
    "accepts a password exactly at the byte limit",
    async () => {
      const atLimit = "a".repeat(MAX_PASSWORD_BYTES);

      const hash = await hashPassword(atLimit);
      await expect(verifyPassword(atLimit, hash)).resolves.toBe(true);
    },
    HASH_TIMEOUT_MS,
  );

  it("returns false for a malformed hash instead of throwing", async () => {
    await expect(verifyPassword("anything", "not-a-bcrypt-hash")).resolves.toBe(
      false,
    );
  });
});
