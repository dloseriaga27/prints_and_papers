import { expect, test } from "@playwright/test";

/**
 * Phase 3 acceptance: business configuration.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

async function signIn(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/**
 * Form fields are addressed by id, not by label.
 *
 * `getByLabel` matches on a substring, and in dev the Next.js overlay renders a
 * button labelled "Open SettingsPage in editor" — which contains "tin", so
 * `getByLabel("TIN")` resolves to that button instead of the field. The ids are
 * set explicitly on every input, so they are unambiguous.
 */
function field(
  page: import("@playwright/test").Page,
  id: string,
): import("@playwright/test").Locator {
  return page.locator(`#${id}`);
}

test.describe("settings", () => {
  test("requires authentication", async ({ page }) => {
    await page.goto("/settings");

    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Fsettings/);
  });

  test("shows the seeded tax configuration", async ({ page }) => {
    await signIn(page);
    await page.goto("/settings");

    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

    // The confirmed registration: non-VAT, percentage tax.
    await expect(page.getByText("Non-VAT (percentage tax)")).toBeVisible();
    await expect(page.getByText("Calendar year (January to December)")).toBeVisible();

    // RR 7-2024 requires this notice on a non-VAT invoice.
    await expect(
      page.getByText("THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX"),
    ).toBeVisible();

    // The rate history is present, so a past period can be reproduced.
    await expect(page.getByRole("cell", { name: "3%", exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: "1%", exact: true })).toBeVisible();
  });

  test("states that no tax is added to invoice lines", async ({ page }) => {
    await signIn(page);
    await page.goto("/settings");

    await expect(
      page.getByText(/no tax is added to an invoice line/),
    ).toBeVisible();
  });

  test("shows the quarterly deadlines for the year", async ({ page }) => {
    await signIn(page);
    await page.goto("/settings");

    await expect(page.getByRole("cell", { name: "2026 Q1" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "2026 Q4" })).toBeVisible();

    // Q1 closes 31 March; the 2551Q deadline is 25 April.
    await expect(page.getByText("2026-04-25")).toBeVisible();

    // 25 April 2026 is a Saturday, so the observed date is Monday the 27th.
    await expect(
      page.getByText("weekend — on or after 2026-04-27"),
    ).toBeVisible();

    // Three of the four 2026 deadlines land on a weekend (25 Apr Sat,
    // 25 Jul Sat, 25 Oct Sun); 25 January 2027 is a Monday and is not flagged.
    await expect(page.getByText(/^weekend — on or after/)).toHaveCount(3);
  });

  test("rejects an invalid TIN and keeps the form open", async ({ page }) => {
    await signIn(page);
    await page.goto("/settings");

    await field(page, "tin").fill("12345");
    await field(page, "addressLine1").fill("123 Rizal Street");
    await field(page, "city").fill("Cebu City");
    await page.getByRole("button", { name: "Save business profile" }).click();

    await expect(page.getByText("Check the highlighted fields.")).toBeVisible();
    await expect(
      page.getByText(/Enter 9 digits, optionally with a branch code/),
    ).toBeVisible();
  });

  test("saves the business profile and reloads it from the database", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/settings");

    await field(page, "tin").fill("669-891-847-00000");
    await field(page, "addressLine1").fill("123 Rizal Street");
    await field(page, "city").fill("Cebu City");
    await field(page, "province").fill("Cebu");
    await field(page, "postalCode").fill("6000");
    await page.getByRole("button", { name: "Save business profile" }).click();

    await expect(page.getByText("Business profile saved.")).toBeVisible();

    // Reload: the values now come from the database, not from the defaults.
    await page.reload();

    await expect(field(page, "addressLine1")).toHaveValue("123 Rizal Street");
    await expect(field(page, "city")).toHaveValue("Cebu City");
    await expect(field(page, "tin")).toHaveValue("669-891-847-00000");

    // The "not configured yet" warning is gone once a profile exists.
    await expect(
      page.getByText(/No business profile is saved yet/),
    ).toBeHidden();
  });
});
