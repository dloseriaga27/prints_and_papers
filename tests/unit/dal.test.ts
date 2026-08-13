import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Authorization tests (PROJECT_SPEC.md testing requirements: allowed actions,
 * denied actions).
 *
 * `auth()` and Prisma are mocked so this stays a fast unit test of the
 * authorization decision itself. The end-to-end flow is covered by
 * `e2e/auth.spec.ts`.
 */

const authMock = vi.fn();
const findUniqueMock = vi.fn();
const redirectMock = vi.fn((path: string) => {
  // next/navigation's redirect() signals by throwing; mirror that so callers
  // that rely on it not returning behave the same way under test.
  throw new Error(`REDIRECT:${path}`);
});

vi.mock("@/auth", () => ({ auth: authMock }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { user: { findUnique: findUniqueMock } },
}));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));

// React.cache memoises per request; in tests each import is a fresh scope, but
// within a single test the same call would be deduped — so reset modules.
async function loadDal() {
  vi.resetModules();
  return import("@/lib/auth/dal");
}

function dbUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "user-1",
    email: "cashier@example.com",
    name: "Cashier One",
    status: "ACTIVE",
    roles: [
      {
        role: {
          name: "CASHIER",
          permissions: [
            { permission: { key: "dashboard.view" } },
            { permission: { key: "pos.create" } },
          ],
        },
      },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getCurrentUser", () => {
  it("returns null when there is no session", async () => {
    authMock.mockResolvedValue(null);

    const { getCurrentUser } = await loadDal();

    await expect(getCurrentUser()).resolves.toBeNull();
    expect(findUniqueMock).not.toHaveBeenCalled();
  });

  it("returns null when the session has no user id", async () => {
    authMock.mockResolvedValue({ user: {} });

    const { getCurrentUser } = await loadDal();

    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it("flattens roles and permissions from the database", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    findUniqueMock.mockResolvedValue(dbUser());

    const { getCurrentUser } = await loadDal();
    const user = await getCurrentUser();

    expect(user?.roles).toEqual(["CASHIER"]);
    expect(user?.permissions.has("pos.create")).toBe(true);
    expect(user?.permissions.has("invoices.void")).toBe(false);
  });

  it("deduplicates permissions granted by more than one role", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    findUniqueMock.mockResolvedValue(
      dbUser({
        roles: [
          {
            role: {
              name: "CASHIER",
              permissions: [{ permission: { key: "dashboard.view" } }],
            },
          },
          {
            role: {
              name: "DESIGNER",
              permissions: [{ permission: { key: "dashboard.view" } }],
            },
          },
        ],
      }),
    );

    const { getCurrentUser } = await loadDal();
    const user = await getCurrentUser();

    expect(user?.roles).toEqual(["CASHIER", "DESIGNER"]);
    expect(user?.permissions.size).toBe(1);
  });

  // The reason permissions are read from the database per request rather than
  // carried in the JWT: a suspension must take effect immediately.
  it.each(["INACTIVE", "SUSPENDED"])(
    "denies a %s account even with a valid session",
    async (status) => {
      authMock.mockResolvedValue({ user: { id: "user-1" } });
      findUniqueMock.mockResolvedValue(dbUser({ status }));

      const { getCurrentUser } = await loadDal();

      await expect(getCurrentUser()).resolves.toBeNull();
    },
  );

  it("denies a deleted account that still holds a valid session", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    findUniqueMock.mockResolvedValue(null);

    const { getCurrentUser } = await loadDal();

    await expect(getCurrentUser()).resolves.toBeNull();
  });

  // Note: React.cache only memoises inside a React request scope, which a
  // plain Node test does not create, so the per-request deduplication cannot
  // be asserted here. It is a property of the Next.js request lifecycle.

  it("never selects the password hash", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    findUniqueMock.mockResolvedValue(dbUser());

    const { getCurrentUser } = await loadDal();
    await getCurrentUser();

    const select = findUniqueMock.mock.calls[0]?.[0]?.select as
      | Record<string, unknown>
      | undefined;

    expect(select).toBeDefined();
    expect(select).not.toHaveProperty("passwordHash");
  });

  it("does not expose the password hash on the returned user", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    // Even if a future query change over-selected, the DTO must not carry it.
    findUniqueMock.mockResolvedValue(dbUser({ passwordHash: "$2b$12$secret" }));

    const { getCurrentUser } = await loadDal();
    const user = await getCurrentUser();

    expect(user).not.toHaveProperty("passwordHash");
    expect(JSON.stringify(user ?? {})).not.toContain("$2b$12$secret");
  });
});

describe("requirePermission", () => {
  it("allows a user holding the permission", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    findUniqueMock.mockResolvedValue(dbUser());

    const { requirePermission } = await loadDal();

    await expect(requirePermission("pos.create")).resolves.toMatchObject({
      id: "user-1",
    });
  });

  it("denies a user lacking the permission", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    findUniqueMock.mockResolvedValue(dbUser());

    const { requirePermission, ForbiddenError } = await loadDal();

    await expect(requirePermission("invoices.void")).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it("redirects an anonymous caller to the login page", async () => {
    authMock.mockResolvedValue(null);

    const { requirePermission } = await loadDal();

    await expect(requirePermission("dashboard.view")).rejects.toThrow(
      "REDIRECT:/login",
    );
    expect(redirectMock).toHaveBeenCalledWith("/login");
  });
});

describe("hasPermission", () => {
  it("reports true for a granted permission and false otherwise", async () => {
    authMock.mockResolvedValue({ user: { id: "user-1" } });
    findUniqueMock.mockResolvedValue(dbUser());

    const { hasPermission } = await loadDal();

    await expect(hasPermission("pos.create")).resolves.toBe(true);
    await expect(hasPermission("tax.manage")).resolves.toBe(false);
  });

  it("reports false rather than throwing when signed out", async () => {
    authMock.mockResolvedValue(null);

    const { hasPermission } = await loadDal();

    await expect(hasPermission("dashboard.view")).resolves.toBe(false);
  });
});
