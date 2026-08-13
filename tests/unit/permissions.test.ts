import { describe, expect, it } from "vitest";

import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
  PERMISSIONS,
  ROLES,
  ROLE_DESCRIPTIONS,
  type Permission,
} from "@/lib/permissions/permissions";

describe("permission catalogue", () => {
  it("has no duplicate keys", () => {
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
  });

  it("uses resource.action keys throughout", () => {
    for (const key of PERMISSIONS) {
      expect(key).toMatch(/^[a-z]+\.[a-z]+$/);
    }
  });

  it("describes every permission", () => {
    for (const key of PERMISSIONS) {
      expect(PERMISSION_DESCRIPTIONS[key]).toBeTruthy();
    }
  });

  it("describes every role", () => {
    for (const role of ROLES) {
      expect(ROLE_DESCRIPTIONS[role]).toBeTruthy();
    }
  });

  it("covers the permissions named in PROJECT_SPEC.md §37", () => {
    // Spot-check the security-sensitive ones rather than restating the list.
    const required: Permission[] = [
      "pos.create",
      "pos.refund",
      "inventory.adjust",
      "invoices.void",
      "payments.refund",
      "tax.manage",
      "users.manage",
      "roles.manage",
      "settings.manage",
      "audit.view",
    ];

    for (const key of required) {
      expect(PERMISSIONS).toContain(key);
    }
  });
});

describe("default role permissions", () => {
  it("defines defaults for every role", () => {
    for (const role of ROLES) {
      expect(DEFAULT_ROLE_PERMISSIONS[role]).toBeDefined();
    }
  });

  it("only grants permissions that exist", () => {
    for (const role of ROLES) {
      for (const key of DEFAULT_ROLE_PERMISSIONS[role]) {
        expect(PERMISSIONS).toContain(key);
      }
    }
  });

  it("grants no duplicates within a role", () => {
    for (const role of ROLES) {
      const granted = DEFAULT_ROLE_PERMISSIONS[role];
      expect(new Set(granted).size).toBe(granted.length);
    }
  });

  it("gives ADMIN every permission", () => {
    expect(new Set(DEFAULT_ROLE_PERMISSIONS.ADMIN)).toEqual(
      new Set(PERMISSIONS),
    );
  });

  it("withholds system administration from every non-admin role", () => {
    const adminOnly: Permission[] = [
      "users.manage",
      "roles.manage",
      "settings.manage",
    ];

    for (const role of ROLES) {
      if (role === "ADMIN") continue;

      for (const key of adminOnly) {
        expect(DEFAULT_ROLE_PERMISSIONS[role]).not.toContain(key);
      }
    }
  });

  it("withholds financially sensitive actions from the cashier role", () => {
    // A cashier takes payments but must not be able to erase the record of one.
    const denied: Permission[] = [
      "invoices.void",
      "payments.refund",
      "pos.refund",
      "inventory.adjust",
      "tax.manage",
      "products.delete",
    ];

    for (const key of denied) {
      expect(DEFAULT_ROLE_PERMISSIONS.CASHIER).not.toContain(key);
    }
  });

  it("gives every role a way in", () => {
    for (const role of ROLES) {
      expect(DEFAULT_ROLE_PERMISSIONS[role]).toContain("dashboard.view");
    }
  });
});
