import "dotenv/config";

import { expect, test } from "@playwright/test";

/**
 * Phase 12 acceptance: BIR-ready reporting.
 *
 * What is tested hardest is the honesty of the page: that it says it is a
 * worksheet and not a filing, that it names the form's own lines, that it uses
 * the rate in force for the quarter rather than today's, and that it refuses to
 * produce a figure when the configuration cannot support one.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

async function signIn(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe("BIR reporting", () => {
  test("requires authentication", async ({ page }) => {
    await page.goto("/bir");

    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Fbir/);
  });

  test("says plainly that it is not a filing", async ({ page }) => {
    await signIn(page);
    await page.goto("/bir");

    // CLAUDE.md — the application must not claim to file anything.
    await expect(
      page.getByText("This is a worksheet, not a filing."),
    ).toBeVisible();
    await expect(
      page.getByText(/Nothing here is transmitted to the BIR/),
    ).toBeVisible();
  });

  test("names the form's own lines and the ATC", async ({ page }) => {
    await signIn(page);
    await page.goto("/bir?year=2026&quarter=3");

    // Addressed as description terms — the labels also appear in the prose
    // around them, and it is the return's own lines being asserted here.
    for (const line of [
      "Alphanumeric Tax Code (ATC)",
      "Taxable Amount",
      "Tax Rate",
      "Tax Due",
      "Less: Creditable Percentage Tax Withheld",
      "Tax Still Payable",
      "Add: Penalties",
      "Total Amount Payable",
    ]) {
      await expect(page.getByRole("term").filter({ hasText: line })).toBeVisible();
    }

    await expect(page.getByText("PT 010")).toBeVisible();
  });

  test("computes at the rate in force for the quarter", async ({ page }) => {
    await signIn(page);
    await page.goto("/bir?year=2026&quarter=1");

    // 3% applies from July 2023 onward, and the rate is read as of the quarter
    // rather than as of today.
    await expect(page.getByText("3.00%")).toBeVisible();
    // The legal basis is carried on the rate itself, so the figure can be
    // justified rather than merely asserted.
    await expect(page.getByText("NIRC Sec. 116").first()).toBeVisible();
  });

  test("refuses a quarter from before the configuration existed", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/bir?year=2022&quarter=2");

    // The seeded configuration starts in 2026. A period before it deliberately
    // fails to resolve rather than guessing one — a figure computed under a
    // configuration that never applied is worse than no figure.
    await expect(
      page.getByText(
        "No tax configuration is in force for this period, so nothing can be computed for it.",
      ),
    ).toBeVisible();
    await expect(
      page.getByText("No return is computed while the problems above stand."),
    ).toBeVisible();
  });

  test("shows the statutory deadline and flags a weekend", async ({ page }) => {
    await signIn(page);
    await page.goto("/bir?year=2026&quarter=1");

    // Q1 2026 closes 31 March; the deadline is 25 April, a Saturday.
    await expect(page.getByText("2026-04-25")).toBeVisible();
    await expect(
      page.getByText(/Falls on a weekend — file on or after 2026-04-27/),
    ).toBeVisible();
    // Holidays are not tracked, and the page admits it.
    await expect(
      page.getByText(/declared holidays are not/),
    ).toBeVisible();
  });

  test("warns that the income tax regime is unrecorded", async ({ page }) => {
    await signIn(page);
    await page.goto("/bir?year=2026&quarter=3");

    // Electing the 8% option would mean no 2551Q is due at all, so an unknown
    // regime is a caveat on every figure here.
    await expect(
      page.getByText(/electing the 8% option instead would mean no 2551Q/),
    ).toBeVisible();
  });

  test("switches quarter and year", async ({ page }) => {
    await signIn(page);
    await page.goto("/bir?year=2026&quarter=1");

    await expect(page.getByText("2026-01-01 to 2026-03-31")).toBeVisible();

    await page.getByRole("link", { name: "Q3", exact: true }).click();
    await expect(page.getByText("2026-07-01 to 2026-09-30")).toBeVisible();
    await expect(page.getByText("BIR Form 2551Q — 2026 Q3")).toBeVisible();
  });

  test("shows the documents behind the taxable amount", async ({ page }) => {
    await signIn(page);
    await page.goto("/bir?year=2026&quarter=3");

    // The figure has to be traceable to the records that produced it.
    await expect(
      page.getByText("Documents issued in the quarter").first(),
    ).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "Gross sales for the quarter" }),
    ).toBeVisible();
  });

  test("computes a nil return for a quarter with no sales", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/bir?year=2020&quarter=1");

    await expect(
      page.getByText("Nothing was issued in this quarter."),
    ).toBeVisible();
  });
});
