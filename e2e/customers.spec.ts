import "dotenv/config";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

/**
 * Phase 4 acceptance: customers.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

/**
 * Every customer this spec creates carries this marker, and is removed after.
 *
 * `FIXTURE_NAME` is inserted directly by `beforeAll` rather than created through
 * the UI, so the tests that edit or archive a customer do not depend on an
 * earlier test having succeeded — Playwright restarts its worker after a
 * failure, which re-runs `beforeAll` and clears everything, and UI-created
 * fixtures then cascade into "not found" everywhere after the first failure.
 */
const TEST_MARKER = "E2E-CUSTOMER-TEST";
const FIXTURE_CODE = "C-E2E01";
const FIXTURE_NAME = "Fixture Testperson";

async function signIn(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(ADMIN_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/** Fields are addressed by id — see the note in settings.spec.ts. */
function field(
  page: import("@playwright/test").Page,
  id: string,
): import("@playwright/test").Locator {
  return page.locator(`#${id}`);
}

async function removeTestCustomers(): Promise<void> {
  const connectionString = process.env["DATABASE_URL"];

  if (connectionString === undefined) {
    throw new Error("DATABASE_URL is not set; cannot clean up after the test.");
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    // Audit rows outlive the customer by design, so clear those too — this is
    // test data, not a real trail.
    await client.query(
      `DELETE FROM audit_logs WHERE entity_type = 'Customer' AND entity_id IN (
         SELECT id FROM customers WHERE notes = $1
       )`,
      [TEST_MARKER],
    );
    await client.query("DELETE FROM customers WHERE notes = $1", [TEST_MARKER]);
  } finally {
    await client.end();
  }
}

/** Inserts the shared fixture customer the edit/archive tests act on. */
async function createFixtureCustomer(): Promise<void> {
  const connectionString = process.env["DATABASE_URL"];

  if (connectionString === undefined) {
    throw new Error("DATABASE_URL is not set; cannot set up the fixture.");
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    await client.query(
      `INSERT INTO customers
         (id, customer_code, type, first_name, last_name, phone, city,
          notes, status, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, 'INDIVIDUAL', $2, $3, '09990000001',
               'Daraga', $4, 'ACTIVE', now(), now())`,
      [FIXTURE_CODE, "Fixture", "Testperson", TEST_MARKER],
    );
  } finally {
    await client.end();
  }
}

test.describe("customers", () => {
  test.beforeAll(async () => {
    await removeTestCustomers();
    await createFixtureCustomer();
  });

  test.afterAll(async () => {
    await removeTestCustomers();
  });

  test("requires authentication", async ({ page }) => {
    await page.goto("/customers");

    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Fcustomers/);
  });

  test("creates a customer and assigns a code", async ({ page }) => {
    await signIn(page);
    await page.goto("/customers/new");

    await field(page, "firstName").fill("Juan");
    await field(page, "lastName").fill("Dela Cruz");
    await field(page, "phone").fill("09171234567");
    await field(page, "city").fill("Daraga");
    await field(page, "notes").fill(TEST_MARKER);
    await page.getByRole("button", { name: "Add customer" }).click();

    // Lands on the new customer's profile.
    await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { name: "Juan Dela Cruz" }),
    ).toBeVisible();

    // A code was allocated server-side.
    await expect(page.getByText(/^C-\d{5}$/)).toBeVisible();
  });

  test("requires a company name for a business", async ({ page }) => {
    await signIn(page);
    await page.goto("/customers/new");

    await page.locator("#type").selectOption("BUSINESS");
    await page.getByRole("button", { name: "Add customer" }).click();

    await expect(page.getByText("Check the highlighted fields.")).toBeVisible();
    await expect(
      page.getByText("A business customer needs a company name."),
    ).toBeVisible();
  });

  test("does not carry a typed name across a type switch", async ({ page }) => {
    await signIn(page);
    await page.goto("/customers/new");

    // Regression: the person and business branches render different fields in
    // the same position. Unkeyed, React reused the inputs and a typed first
    // name reappeared as the company name — which could then be saved.
    await field(page, "firstName").fill("Juan");
    await page.locator("#type").selectOption("BUSINESS");

    await expect(field(page, "companyName")).toHaveValue("");
  });

  test("creates a business customer with a TIN", async ({ page }) => {
    await signIn(page);
    await page.goto("/customers/new");

    await page.locator("#type").selectOption("BUSINESS");
    await field(page, "companyName").fill("Cruz Trading");
    await field(page, "contactPerson").fill("Ana Cruz");
    await field(page, "tin").fill("669891847");
    await field(page, "notes").fill(TEST_MARKER);
    await page.getByRole("button", { name: "Add customer" }).click();

    await expect(
      page.getByRole("heading", { name: "Cruz Trading" }),
    ).toBeVisible();
    // Stored split, redisplayed in full form.
    await expect(page.getByText("669-891-847-00000")).toBeVisible();
  });

  test("finds a customer by search and filters by type", async ({ page }) => {
    await signIn(page);

    await page.goto("/customers?q=Cruz+Trading");
    await expect(page.getByRole("cell", { name: "Cruz Trading" })).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "Juan Dela Cruz" }),
    ).toBeHidden();

    // A phone number finds the individual.
    await page.goto("/customers?q=09171234567");
    await expect(
      page.getByRole("cell", { name: "Juan Dela Cruz" }),
    ).toBeVisible();

    // Type filter narrows to businesses.
    await page.goto("/customers?type=BUSINESS");
    await expect(page.getByRole("cell", { name: "Cruz Trading" })).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "Juan Dela Cruz" }),
    ).toBeHidden();
  });

  test("shows an empty state when nothing matches", async ({ page }) => {
    await signIn(page);
    await page.goto("/customers?q=zzzz-no-such-customer");

    await expect(
      page.getByText("No customers match those filters"),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Clear filters" }),
    ).toBeVisible();
  });

  test("edits a customer", async ({ page }) => {
    await signIn(page);
    await page.goto(`/customers?q=${FIXTURE_CODE}`);
    await page.getByRole("link", { name: FIXTURE_NAME }).click();
    await page.getByRole("link", { name: "Edit" }).click();

    await field(page, "city").fill("Legazpi");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}$/);
    await expect(page.getByText("Legazpi")).toBeVisible();
  });

  test("archives and restores without deleting", async ({ page }) => {
    await signIn(page);
    await page.goto(`/customers?q=${FIXTURE_CODE}`);
    await page.getByRole("link", { name: FIXTURE_NAME }).click();

    // Archiving takes a deliberate second click.
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(page.getByText(/Archive this customer\?/)).toBeVisible();
    await page.getByRole("button", { name: "Yes, archive" }).click();

    await expect(page.getByText(/This customer is archived/)).toBeVisible();

    // Gone from the default list...
    await page.goto(`/customers?q=${FIXTURE_CODE}`);
    await expect(page.getByRole("cell", { name: FIXTURE_NAME })).toBeHidden();

    // ...but still there, and restorable.
    await page.goto(`/customers?q=${FIXTURE_CODE}&status=ALL`);
    await page.getByRole("link", { name: FIXTURE_NAME }).click();
    await page.getByRole("button", { name: "Restore customer" }).click();

    // Wait for the restore to land before navigating: the page swaps back to
    // the archive controls, so that is the signal the action finished.
    await expect(
      page.getByRole("button", { name: "Archive", exact: true }),
    ).toBeVisible();

    await page.goto(`/customers?q=${FIXTURE_CODE}`);
    await expect(
      page.getByRole("cell", { name: FIXTURE_NAME }),
    ).toBeVisible();
  });

  test("sorts by code and keeps the sort in the URL", async ({ page }) => {
    await signIn(page);
    await page.goto("/customers");

    await page.getByRole("link", { name: /Sort by Code/ }).click();

    await expect(page).toHaveURL(/sort=code/);
    await expect(page.getByRole("link", { name: /Sort by Code/ })).toBeVisible();
  });
});
