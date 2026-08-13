import { expect, test } from "@playwright/test";

/**
 * Phase 2 acceptance: the authentication and authorization flow.
 *
 * Requires the database to be running and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

test.describe("authentication", () => {
  test("redirects an anonymous visitor to the login page", async ({ page }) => {
    await page.goto("/dashboard");

    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.getByRole("heading", { name: "Prints and Papers" }),
    ).toBeVisible();
  });

  test("preserves the intended destination as a callback URL", async ({
    page,
  }) => {
    await page.goto("/orders");

    await expect(page).toHaveURL(/callbackUrl=%2Forders/);
  });

  test("rejects invalid credentials without revealing why", async ({ page }) => {
    await page.goto("/login");

    await page.getByLabel("Email").fill(ADMIN_EMAIL);
    await page.getByLabel("Password").fill("definitely-the-wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();

    // Scoped to the form: Next renders its own role="alert" route announcer.
    await expect(page.locator("form").getByRole("alert")).toContainText(
      "Invalid email or password.",
    );
    // Still on the login page, no session established.
    await expect(page).toHaveURL(/\/login/);
  });

  test("rejects an unknown account with the same generic message", async ({
    page,
  }) => {
    await page.goto("/login");

    await page.getByLabel("Email").fill("nobody@example.com");
    await page.getByLabel("Password").fill("whatever");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.locator("form").getByRole("alert")).toContainText(
      "Invalid email or password.",
    );
  });

  test("signs in, lands on the dashboard, and signs out", async ({ page }) => {
    await page.goto("/login");

    await page.getByLabel("Email").fill(ADMIN_EMAIL);
    await page.getByLabel("Password").fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(
      page.getByRole("heading", { name: /Welcome back/ }),
    ).toBeVisible();

    // The admin role and its full permission set are rendered from the DB.
    await expect(page.getByText("ADMIN").first()).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();

    await expect(page).toHaveURL(/\/login/);

    // The session is genuinely gone, not just navigated away from.
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("returns a signed-in user to their callback destination", async ({
    page,
  }) => {
    await page.goto("/login?callbackUrl=%2Fdashboard");

    await page.getByLabel("Email").fill(ADMIN_EMAIL);
    await page.getByLabel("Password").fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/dashboard/);
  });
});
