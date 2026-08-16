import "dotenv/config";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

/**
 * Phase 13 acceptance: security and audit hardening.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

/** Its own address, so throttling it cannot lock the seeded administrator out. */
const THROTTLE_EMAIL = "e2e-throttle@printsandpapers.local";
const NEW_USER_EMAIL = "e2e-new-user@printsandpapers.local";

async function signIn(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

function field(
  page: import("@playwright/test").Page,
  id: string,
): import("@playwright/test").Locator {
  return page.locator(`#${id}`);
}

async function withDb<T>(run: (client: Client) => Promise<T>): Promise<T> {
  const connectionString = process.env["DATABASE_URL"];

  if (connectionString === undefined) {
    throw new Error("DATABASE_URL is not set; cannot prepare the test data.");
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

async function removeTestData(): Promise<void> {
  await withDb(async (client) => {
    // Sign-in attempts are audited against the email that was typed.
    await client.query(
      "DELETE FROM audit_logs WHERE entity_type = 'SignIn' AND entity_id = ANY($1)",
      [[THROTTLE_EMAIL, NEW_USER_EMAIL]],
    );
    await client.query(
      `DELETE FROM audit_logs
        WHERE entity_type = 'User'
          AND entity_id IN (SELECT id FROM users WHERE email = $1)`,
      [NEW_USER_EMAIL],
    );
    await client.query("DELETE FROM users WHERE email = $1", [NEW_USER_EMAIL]);
  });
}

/** Fails a sign-in `times` times against the throttle address. */
async function failSignIn(
  page: import("@playwright/test").Page,
  times: number,
): Promise<void> {
  for (let attempt = 0; attempt < times; attempt += 1) {
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(THROTTLE_EMAIL);
    await page
      .getByLabel("Password", { exact: true })
      .fill(`definitely-wrong-${attempt}`);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("form").getByRole("alert")).toBeVisible();
  }
}

test.describe("security", () => {
  test.beforeAll(async () => {
    await removeTestData();
  });

  test.afterAll(async () => {
    await removeTestData();
  });

  test("audits a successful sign-in", async ({ page }) => {
    await signIn(page);
    await page.goto("/audit?action=USER_SIGNED_IN");

    await expect(
      page.getByRole("cell", { name: "User signed in" }).first(),
    ).toBeVisible();
    await expect(page.getByRole("cell", { name: /SignIn/ }).first()).toBeVisible();
  });

  test("audits a failed sign-in without recording the password", async ({
    page,
  }) => {
    await failSignIn(page, 1);
    await signIn(page);
    await page.goto(`/audit?action=USER_SIGN_IN_FAILED&q=${THROTTLE_EMAIL}`);

    await expect(
      page.getByRole("cell", { name: "User sign in failed" }).first(),
    ).toBeVisible();
    // The reason is for whoever reads the log; the password never appears.
    await expect(page.getByText("NO_SUCH_USER").first()).toBeVisible();
    await expect(page.getByText(/definitely-wrong/)).toHaveCount(0);
  });

  test("locks the door after repeated failures", async ({ page }) => {
    // Five failures inside the window closes it.
    await failSignIn(page, 5);

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(THROTTLE_EMAIL);
    await page.getByLabel("Password", { exact: true }).fill("wrong-again");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(
      page.getByText(/Too many failed attempts for that email/),
    ).toBeVisible();
  });

  test("throttling one address does not lock out another", async ({ page }) => {
    await failSignIn(page, 5);

    // The administrator signs in normally — the throttle is per identity.
    await signIn(page);
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("says nothing about whether an address has an account", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill("nobody@example.test");
    await page.getByLabel("Password", { exact: true }).fill("whatever-123456");
    await page.getByRole("button", { name: "Sign in" }).click();

    const unknown = await page
      .locator("form")
      .getByRole("alert")
      .textContent();

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(ADMIN_EMAIL);
    await page.getByLabel("Password", { exact: true }).fill("wrong-password-1");
    await page.getByRole("button", { name: "Sign in" }).click();

    // Identical wording for "no such account" and "wrong password".
    await expect(page.locator("form").getByRole("alert")).toHaveText(
      unknown ?? "",
    );
  });

  test("the audit log offers no way to change anything", async ({ page }) => {
    await signIn(page);
    await page.goto("/audit");

    await expect(page.getByText(/Append-only/)).toBeVisible();
    // No destructive control anywhere on the page.
    await expect(page.getByRole("button", { name: /delete/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /edit/i })).toHaveCount(0);
  });

  test("filters the audit log by action", async ({ page }) => {
    await signIn(page);
    await page.goto("/audit?action=USER_SIGNED_IN");

    await expect(page.locator("#action")).toHaveValue("USER_SIGNED_IN");
    await expect(
      page.getByRole("cell", { name: "User signed in" }).first(),
    ).toBeVisible();
  });

  test("creates an account with roles", async ({ page }) => {
    await signIn(page);
    await page.goto("/users/new");

    await field(page, "name").fill("E2E Counter Staff");
    await field(page, "email").fill(NEW_USER_EMAIL);
    await field(page, "password").fill("a-long-enough-password");
    await page.getByRole("checkbox", { name: /CASHIER/ }).check();
    await page.getByRole("button", { name: "Add user" }).click();

    await expect(page).toHaveURL(/\/users$/);
    // Exact: the row's Edit link is labelled "Edit E2E Counter Staff", which
    // a substring match would also find.
    await expect(
      page.getByRole("cell", { name: "E2E Counter Staff", exact: true }),
    ).toBeVisible();
    // Scoped to the account's own row — the roles table below lists CASHIER too.
    await expect(
      page
        .getByRole("row")
        .filter({ hasText: "E2E Counter Staff" })
        .getByText("CASHIER"),
    ).toBeVisible();
  });

  test("refuses a password that is too short", async ({ page }) => {
    await signIn(page);
    await page.goto("/users/new");

    await field(page, "name").fill("E2E Short Password");
    await field(page, "email").fill("e2e-short@printsandpapers.local");
    await field(page, "password").fill("short");
    await page.getByRole("button", { name: "Add user" }).click();

    await expect(page.locator("#password-error")).toContainText(
      /at least 12 characters/i,
    );
  });

  test("refuses a duplicate email", async ({ page }) => {
    await signIn(page);
    await page.goto("/users/new");

    await field(page, "name").fill("E2E Duplicate");
    await field(page, "email").fill(ADMIN_EMAIL);
    await field(page, "password").fill("a-long-enough-password");
    await page.getByRole("button", { name: "Add user" }).click();

    await expect(page.locator("#email-error")).toContainText(
      "An account already uses that email address.",
    );
  });

  test("will not let the last administrator lock themselves out", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/users");
    await page.getByRole("link", { name: /^Edit System Administrator$/ }).click();

    // Wait for the edit page before asserting: the list's own status filter
    // shares the id, and asserting mid-navigation catches the wrong one.
    await expect(
      page.getByRole("heading", { name: "System Administrator" }),
    ).toBeVisible();

    // Its own account, so the status control is disabled and says why.
    await expect(page.getByLabel("Status", { exact: true })).toBeDisabled();
    await expect(
      page.getByText("You cannot deactivate your own account."),
    ).toBeVisible();

    // Stripping the only administrator's roles is refused by the service.
    await page.getByRole("checkbox", { name: /ADMIN/ }).uncheck();
    await page.getByRole("button", { name: "Save changes" }).click();

    // Reported twice on purpose: once as the form alert, once against the
    // field to fix. Assert each specifically.
    await expect(page.locator("#roleIds-error")).toContainText(
      /only active account that can manage users/,
    );
    await expect(page.locator("form").getByRole("alert")).toContainText(
      /only active account that can manage users/,
    );
  });
});
