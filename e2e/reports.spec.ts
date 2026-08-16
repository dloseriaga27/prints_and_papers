import "dotenv/config";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

/**
 * Phase 11 acceptance: reports.
 *
 * The scenarios that matter are the period boundaries and the separation of
 * sales from collections — the two things a report can get wrong in a way
 * nobody notices until a return has been filed.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

const EXPENSE_PAYEE = "E2E Reports Electric";

async function signIn(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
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
    await client.query("DELETE FROM expenses WHERE payee = $1", [EXPENSE_PAYEE]);
  });
}

/** An expense dated inside a known month, so the period filter is testable. */
async function createExpense(on: string, amount: string): Promise<void> {
  await withDb(async (client) => {
    const sequence = await client.query<{
      prefix: string;
      padding: number;
      next_number: number;
    }>(
      `UPDATE document_sequences SET next_number = next_number + 1
        WHERE document_type = 'EXPENSE'
        RETURNING prefix, padding, next_number`,
    );

    const row = sequence.rows[0];

    if (row === undefined) {
      throw new Error("No EXPENSE sequence is configured.");
    }

    const number = `${row.prefix}${String(row.next_number - 1).padStart(row.padding, "0")}`;

    await client.query(
      `INSERT INTO expenses
         (id, expense_number, category, expense_date, payee, amount, method,
          created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, 'ELECTRICITY', $2::date, $3, $4,
               'CASH', now(), now())`,
      [number, on, EXPENSE_PAYEE, amount],
    );
  });
}

test.describe("reports", () => {
  test.beforeAll(async () => {
    await removeTestData();
    // Two months, so the period filter has something to separate.
    await createExpense("2026-03-10", "1000.00");
    await createExpense("2026-04-10", "2500.00");
  });

  test.afterAll(async () => {
    await removeTestData();
  });

  test("requires authentication", async ({ page }) => {
    await page.goto("/reports");

    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Freports/);
  });

  test("defaults to the current month", async ({ page }) => {
    await signIn(page);
    await page.goto("/reports");

    const month = new Date().toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "Asia/Manila",
    });

    await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
    await expect(page.getByText(month)).toBeVisible();
  });

  test("states the basis of each figure", async ({ page }) => {
    await signIn(page);
    await page.goto("/reports");

    // The same period answers differently depending on the question, and a
    // reader who does not know which they are looking at cannot use either.
    await expect(
      page.getByText(/documents issued in this period/),
    ).toBeVisible();
    await expect(
      page.getByText(/payments received in this period/),
    ).toBeVisible();
  });

  test("shows a month's expenses and not the next month's", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/reports?period=MONTH&on=2026-03-15");

    await expect(page.getByText("March 2026")).toBeVisible();
    await expect(page.getByText("₱1,000.00").first()).toBeVisible();
    await expect(page.getByText("₱2,500.00")).toHaveCount(0);

    await page.goto("/reports?period=MONTH&on=2026-04-15");

    await expect(page.getByText("April 2026")).toBeVisible();
    await expect(page.getByText("₱2,500.00").first()).toBeVisible();
  });

  test("rolls both months up into the quarter", async ({ page }) => {
    await signIn(page);
    await page.goto("/reports?period=QUARTER&on=2026-03-15");

    // March and April fall in different quarters, so Q1 has only the first.
    await expect(page.getByText("2026 Q1")).toBeVisible();
    await expect(page.getByText("2026-01-01 to 2026-03-31")).toBeVisible();
    await expect(page.getByText("₱1,000.00").first()).toBeVisible();

    await page.goto("/reports?period=YEAR&on=2026-03-15");

    // The year holds both.
    await expect(page.getByText("2026-01-01 to 2026-12-31")).toBeVisible();
    await expect(page.getByText("₱3,500.00").first()).toBeVisible();
  });

  test("steps between periods", async ({ page }) => {
    await signIn(page);
    await page.goto("/reports?period=MONTH&on=2026-04-15");

    await page.getByRole("link", { name: "Previous month" }).click();
    await expect(page.getByText("March 2026")).toBeVisible();

    await page.getByRole("link", { name: "Next month" }).click();
    await expect(page.getByText("April 2026")).toBeVisible();
  });

  test("switches period without losing the date", async ({ page }) => {
    await signIn(page);
    await page.goto("/reports?period=MONTH&on=2026-04-15");

    await page.getByRole("link", { name: "Day", exact: true }).click();
    await expect(page.getByText("2026-04-01 to 2026-04-01")).toBeVisible();

    await page.getByRole("link", { name: "Year", exact: true }).click();
    await expect(page.getByText("2026-01-01 to 2026-12-31")).toBeVisible();
  });

  test("labels the profit figure as an estimate", async ({ page }) => {
    await signIn(page);
    await page.goto("/reports?period=MONTH&on=2026-04-15");

    // PROJECT_SPEC.md §27 — management estimates must be distinguishable from
    // accounting figures.
    await expect(
      page.getByText("A management estimate, not an accounting figure."),
    ).toBeVisible();
    await expect(page.getByText(/not a figure to file/)).toBeVisible();
  });

  test("says tax on lines is nil under a non-VAT registration", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/reports");

    await expect(
      page.getByText("Nil — percentage tax is the seller's own"),
    ).toBeVisible();
  });
});
