import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";

import { isSensitiveKey, REDACTED, redactSensitive } from "./redact";

describe("isSensitiveKey", () => {
  it("matches the field names that must never be logged", () => {
    for (const key of [
      "password",
      "passwordHash",
      "password_hash",
      "apiKey",
      "api_key",
      "accessToken",
      "refresh_token",
      "clientSecret",
      "credentials",
      "sessionToken",
      "authorization",
      "cookie",
      "otp",
      "cvv",
      "privateKey",
      "salt",
    ]) {
      expect(isSensitiveKey(key), key).toBe(true);
    }
  });

  it("leaves ordinary fields alone", () => {
    for (const key of ["email", "name", "amount", "userAgent", "ipAddress", "status"]) {
      expect(isSensitiveKey(key), key).toBe(false);
    }
  });
});

describe("redactSensitive", () => {
  it("redacts a password hash passed in with a whole user row", () => {
    const result = redactSensitive({
      id: "u1",
      email: "kris@example.com",
      passwordHash: "$2b$12$abcdefghijklmnop",
      status: "ACTIVE",
    });

    expect(result).toEqual({
      id: "u1",
      email: "kris@example.com",
      passwordHash: REDACTED,
      status: "ACTIVE",
    });
  });

  it("redacts nested and array-nested secrets", () => {
    expect(
      redactSensitive({
        integration: { name: "Shopee", apiKey: "live_123" },
        users: [{ email: "a@b.c", password: "hunter2" }],
      }),
    ).toEqual({
      integration: { name: "Shopee", apiKey: REDACTED },
      users: [{ email: "a@b.c", password: REDACTED }],
    });
  });

  it("records a Decimal as its exact digits, never as a float", () => {
    // The scale is not padded to centavos: this is a generic value recorder, and
    // the reader formats. What matters is that no precision is lost.
    expect(redactSensitive({ total: new Prisma.Decimal("3600.50") })).toEqual({
      total: "3600.5",
    });

    expect(
      redactSensitive({ sum: new Prisma.Decimal("0.1").plus("0.2") }),
    ).toEqual({ sum: "0.3" });

    expect(
      redactSensitive({ rate: new Prisma.Decimal("3.0000") }),
    ).toEqual({ rate: "3" });
  });

  it("records dates as ISO strings", () => {
    expect(
      redactSensitive({ createdAt: new Date("2026-08-13T02:00:00.000Z") }),
    ).toEqual({ createdAt: "2026-08-13T02:00:00.000Z" });
  });

  it("survives a circular reference", () => {
    const node: Record<string, unknown> = { name: "loop" };
    node["self"] = node;

    expect(redactSensitive(node)).toEqual({ name: "loop", self: "[circular]" });
  });

  it("converts values JSON cannot hold rather than dropping them", () => {
    expect(
      redactSensitive({
        big: 10n,
        fn: () => undefined,
        nope: Number.NaN,
        missing: undefined,
        error: new Error("boom"),
      }),
    ).toEqual({
      big: "10",
      fn: "[function]",
      nope: "NaN",
      missing: null,
      error: "Error: boom",
    });
  });

  it("passes primitives and null through", () => {
    expect(redactSensitive("plain")).toBe("plain");
    expect(redactSensitive(42)).toBe(42);
    expect(redactSensitive(true)).toBe(true);
    expect(redactSensitive(null)).toBeNull();
    expect(redactSensitive(undefined)).toBeNull();
  });

  it("truncates pathologically deep structures instead of recursing forever", () => {
    let deep: Record<string, unknown> = { value: "bottom" };

    for (let i = 0; i < 30; i += 1) {
      deep = { nested: deep };
    }

    // Does not throw, and terminates.
    expect(JSON.stringify(redactSensitive(deep))).toContain("[truncated]");
  });
});
