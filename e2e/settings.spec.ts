import "dotenv/config";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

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
  await page.getByLabel("Email", { exact: true }).fill(ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(ADMIN_PASSWORD);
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

/**
 * The rate-change test writes real configuration, so it undoes itself.
 *
 * Without this the dev database would keep a fabricated rate — and the test
 * would not be repeatable, because `(kind, effective_from)` is unique.
 */
const TEST_RATE_MARKER = "E2E test change — safe to delete";
const TEST_ATP_MARKER = "ATP-E2E-TEST";
const TEST_CONFIG_MARKER = "E2E test switch — safe to delete";
/** `CONFIGURATION_EFFECTIVE_FROM` in src/config/business-defaults.ts. */
const SEEDED_CONFIG_FROM = "2026-01-01";

async function restoreSeededRates(): Promise<void> {
  const connectionString = process.env["DATABASE_URL"];

  if (connectionString === undefined) {
    throw new Error("DATABASE_URL is not set; cannot clean up after the test.");
  }

  // Raw `pg` rather than Prisma: Playwright's TypeScript loader is CommonJS and
  // cannot load the generated ESM client.
  const client = new Client({ connectionString });
  await client.connect();

  try {
    const removed = await client.query(
      "DELETE FROM tax_rates WHERE legal_basis = $1",
      [TEST_RATE_MARKER],
    );

    if ((removed.rowCount ?? 0) > 0) {
      // Re-open the rate the test closed, so the seeded history is intact.
      await client.query(
        "UPDATE tax_rates SET effective_to = NULL WHERE kind = 'PERCENTAGE_TAX' AND effective_from = DATE '2023-07-01'",
      );
    }

    // Release the test booklet range, so the "no range recorded" test is
    // meaningful again on the next run.
    await client.query(
      "UPDATE document_sequences SET atp_number = NULL, atp_issued_at = NULL, range_start = NULL, range_end = NULL, next_number = 1 WHERE atp_number = $1",
      [TEST_ATP_MARKER],
    );

    // Drop any configuration a test superseded the seeded one with, and reopen
    // the seeded row — otherwise the next run starts on sales invoices and the
    // acknowledgement-receipt tests become meaningless.
    //
    // The reopen is unconditional on purpose. A run that died between closing
    // the seeded row and inserting its successor leaves nothing in force, and a
    // reopen that only fires when a successor was found would never repair it.
    await client.query("DELETE FROM tax_configurations WHERE notes = $1", [
      TEST_CONFIG_MARKER,
    ]);
    await client.query(
      "UPDATE tax_configurations SET effective_to = NULL WHERE effective_from = $1",
      [SEEDED_CONFIG_FROM],
    );
  } finally {
    await client.end();
  }
}

/**
 * Makes the Sales Invoice the current document, without going through the UI.
 *
 * Used by the tests that are about the Authority to Print block rather than
 * about switching. A UI-driven switch in an earlier test would make them
 * depend on it — and a failure there restarts the worker, which would cascade.
 */
async function useSalesInvoice(): Promise<void> {
  const connectionString = process.env["DATABASE_URL"];

  if (connectionString === undefined) {
    throw new Error("DATABASE_URL is not set; cannot set up the test.");
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    await client.query("DELETE FROM tax_configurations WHERE notes = $1", [
      TEST_CONFIG_MARKER,
    ]);

    // Reopen the seeded row first. An earlier test may already have superseded
    // it, and deleting that successor above would otherwise leave *no*
    // configuration in force — which correctly hides half the settings page.
    await client.query(
      "UPDATE tax_configurations SET effective_to = NULL WHERE effective_from = $1",
      [SEEDED_CONFIG_FROM],
    );

    // Supersede exactly as the service does: close the current row on the day
    // the new one starts, and carry every other field forward.
    await client.query(
      `INSERT INTO tax_configurations
         (id, registration_type, taxpayer_type, income_tax_regime,
          accounting_period, fiscal_year_start_month, sales_document,
          invoice_authorisation, invoice_notice, invoice_threshold,
          effective_from, effective_to, notes, created_at, updated_at)
       SELECT gen_random_uuid()::text, registration_type, taxpayer_type,
              income_tax_regime, accounting_period, fiscal_year_start_month,
              'SALES_INVOICE', invoice_authorisation, invoice_notice,
              invoice_threshold, CURRENT_DATE, NULL, $1, now(), now()
         FROM tax_configurations
        WHERE effective_to IS NULL
        ORDER BY effective_from DESC
        LIMIT 1`,
      [TEST_CONFIG_MARKER],
    );

    await client.query(
      `UPDATE tax_configurations
          SET effective_to = CURRENT_DATE
        WHERE effective_to IS NULL AND notes IS DISTINCT FROM $1`,
      [TEST_CONFIG_MARKER],
    );
  } finally {
    await client.end();
  }
}

test.describe("settings", () => {
  // Also before, so a run that crashed part-way does not poison the next one.
  test.beforeAll(async () => {
    await restoreSeededRates();
  });

  test.afterAll(async () => {
    await restoreSeededRates();
  });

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

  test("issues acknowledgement receipts and says they are supplementary", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/settings");

    await expect(page.getByText("Acknowledgement Receipt").first()).toBeVisible();
    // The wording is the point: an acknowledgement receipt is a supplementary
    // document under RR 7-2024, not the BIR primary sales document.
    await expect(page.getByText(/supplementary document/).first()).toBeVisible();
    await expect(page.getByText(/claim of input tax/).first()).toBeVisible();

    // No Authority to Print applies, so nothing is blocked.
    await expect(
      page.getByText(/Invoices are issued from BIR-printed booklets/),
    ).toBeHidden();
  });

  test("switching to sales invoices surfaces the Authority to Print block", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/settings");

    await page.locator("#salesDocument").selectOption("SALES_INVOICE");
    await field(page, "salesDocumentFrom").fill(
      new Date().toISOString().slice(0, 10),
    );
    await field(page, "salesDocumentNotes").fill(TEST_CONFIG_MARKER);
    await page.getByRole("button", { name: "Apply from that date" }).click();

    await expect(
      page.getByText(/Sales invoices will be issued from that date/),
    ).toBeVisible();

    // Now the booklet rule bites: the serials are pre-printed, so the system
    // must not invent one until the authorised range is recorded.
    await expect(
      page.getByText(/Invoices are issued from BIR-printed booklets/),
    ).toBeVisible();
    await expect(
      page.getByText("Manual, BIR-printed (Authority to Print)"),
    ).toBeVisible();
  });

  test("records a booklet range and clears the block", async ({ page }) => {
    await useSalesInvoice();
    await signIn(page);
    await page.goto("/settings");

    await field(page, "atpNumber").fill(TEST_ATP_MARKER);
    await field(page, "rangeStart").fill("1001");
    await field(page, "rangeEnd").fill("1500");
    await page.getByRole("button", { name: "Record booklet range" }).click();

    // Numbering starts at the first serial printed on the booklet.
    await expect(
      page.getByText("The next invoice will use serial 1001."),
    ).toBeVisible();

    // The warning is gone and the range is shown against the sequence.
    await expect(
      page.getByText(/Invoices are issued from BIR-printed booklets/),
    ).toBeHidden();
    await expect(page.getByRole("cell", { name: "1001 – 1500" })).toBeVisible();
  });

  test("changes the percentage tax rate without rewriting history", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/settings");

    await field(page, "rate").fill("5");
    await field(page, "effectiveFrom").fill("2027-01-01");
    await field(page, "legalBasis").fill(TEST_RATE_MARKER);
    await page.getByRole("button", { name: "Apply new rate" }).click();

    await expect(page.getByText("Percentage tax rate updated.")).toBeVisible();

    // The new rate is current...
    await expect(page.getByRole("cell", { name: "5%", exact: true })).toBeVisible();
    // ...and the 3% rate is still there, now closed on the changeover date, so
    // a 2026 report still resolves 3%.
    await expect(page.getByRole("cell", { name: "3%", exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: "2027-01-01" })).toHaveCount(2);
  });

  test("refuses a rate change that would start before the current rate", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/settings");

    await field(page, "rate").fill("7");
    await field(page, "effectiveFrom").fill("2019-01-01");
    await page.getByRole("button", { name: "Apply new rate" }).click();

    // Reported twice on purpose: once as the form-level alert, once against the
    // field the user has to fix.
    await expect(page.locator("form").getByRole("alert")).toContainText(
      "must start after the version it supersedes",
    );
    await expect(page.locator("#effectiveFrom-error")).toContainText(
      "must start after the version it supersedes",
    );
  });

  test("rejects an invalid TIN and keeps the form open", async ({ page }) => {
    await signIn(page);
    await page.goto("/settings");

    await field(page, "tin").fill("12345");
    await field(page, "addressLine1").fill("P2");
    await field(page, "city").fill("Daraga");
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

    // The real registered details, so the test leaves the database correct
    // rather than seeding placeholder data that could reach an invoice.
    await field(page, "registeredName").fill("Prints and Papers By Kris");
    await field(page, "tradeName").fill("P&P by K");
    await field(page, "tin").fill("669-891-847-00000");
    await field(page, "addressLine1").fill("P2");
    await field(page, "barangay").fill("Bañadero");
    await field(page, "city").fill("Daraga");
    await field(page, "province").fill("Albay");
    await page.getByRole("button", { name: "Save business profile" }).click();

    await expect(page.getByText("Business profile saved.")).toBeVisible();

    // Reload: the values now come from the database, not from the defaults.
    await page.reload();

    await expect(field(page, "addressLine1")).toHaveValue("P2");
    await expect(field(page, "barangay")).toHaveValue("Bañadero");
    await expect(field(page, "city")).toHaveValue("Daraga");
    await expect(field(page, "province")).toHaveValue("Albay");
    // Stored split into TIN + branch code, then re-rendered as the full form.
    await expect(field(page, "tin")).toHaveValue("669-891-847-00000");

    // The "not configured yet" warning is gone once a profile exists.
    await expect(
      page.getByText(/No business profile is saved yet/),
    ).toBeHidden();
  });
});
