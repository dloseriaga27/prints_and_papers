import "dotenv/config";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

/**
 * Phase 6 acceptance: materials and the stock ledger.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

/**
 * SKUs this spec owns. Cleared before and after so the run is repeatable.
 *
 * As in the products spec, the shared fixture is inserted directly rather than
 * created through the UI: Playwright restarts its worker after a failure, which
 * re-runs `beforeAll`, and UI-created fixtures would turn one failure into a
 * cascade of "material not found".
 */
const TEST_SKUS = ["E2E-VINYL", "E2E-LEDGER"];
const FIXTURE_SKU = "E2E-LEDGER";
const FIXTURE_NAME = "E2E Ledger Material";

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

async function removeTestMaterials(): Promise<void> {
  await withDb(async (client) => {
    // Nothing cascades here on purpose: a material with ledger history cannot
    // be deleted out from under its movements, so the test tears down in
    // order. Both sides of a reversal go in one statement, since the
    // self-reference is only checked once the statement completes.
    await client.query(
      `DELETE FROM audit_logs
        WHERE entity_type IN ('Material', 'InventoryMovement')
          AND entity_id IN (
            SELECT id FROM materials WHERE sku = ANY($1)
            UNION ALL
            SELECT m.id FROM inventory_movements m
              JOIN materials mat ON mat.id = m.material_id
             WHERE mat.sku = ANY($1)
          )`,
      [TEST_SKUS],
    );
    await client.query(
      `DELETE FROM inventory_movements
        WHERE material_id IN (SELECT id FROM materials WHERE sku = ANY($1))`,
      [TEST_SKUS],
    );
    await client.query("DELETE FROM materials WHERE sku = ANY($1)", [TEST_SKUS]);
  });
}

/** Inserts the shared fixture material with an opening-stock movement. */
async function createFixtureMaterial(): Promise<void> {
  await withDb(async (client) => {
    const material = await client.query<{ id: string }>(
      `INSERT INTO materials
         (id, sku, name, category, unit, cost_per_unit, reorder_level,
          is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, $2, 'Testing', 'SHEET',
               2.50, 1000, true, now(), now())
       RETURNING id`,
      [FIXTURE_SKU, FIXTURE_NAME],
    );

    const materialId = material.rows[0]?.id;

    if (materialId === undefined) {
      throw new Error("Fixture material was not inserted.");
    }

    await client.query(
      `INSERT INTO inventory_movements
         (id, material_id, type, quantity, reason, created_at)
       VALUES (gen_random_uuid()::text, $1, 'INITIAL_STOCK', 500,
               'Opening count', now())`,
      [materialId],
    );
  });
}

async function openFixture(
  page: import("@playwright/test").Page,
): Promise<void> {
  await page.goto(`/inventory?q=${FIXTURE_SKU}&active=all`);
  await page.getByRole("link", { name: FIXTURE_NAME }).click();
  await expect(page.getByRole("heading", { name: FIXTURE_NAME })).toBeVisible();
}

test.describe("inventory", () => {
  test.beforeAll(async () => {
    await removeTestMaterials();
    await createFixtureMaterial();
  });

  test.afterAll(async () => {
    await removeTestMaterials();
  });

  test("requires authentication", async ({ page }) => {
    await page.goto("/inventory");

    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Finventory/);
  });

  test("creates a material with opening stock recorded as a movement", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/inventory/new");

    await field(page, "sku").fill("e2e-vinyl");
    await field(page, "name").fill("E2E Vinyl Roll");
    await field(page, "category").fill("Testing");
    await page.locator("#unit").selectOption("SQUARE_FOOT");
    await field(page, "costPerUnit").fill("18");
    await field(page, "reorderLevel").fill("100");
    await field(page, "openingStock").fill("250");
    await page.getByRole("button", { name: "Add material" }).click();

    await expect(page).toHaveURL(/\/inventory\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { name: "E2E Vinyl Roll" }),
    ).toBeVisible();

    // SKU is normalised to upper case.
    await expect(page.getByText("E2E-VINYL")).toBeVisible();
    // The opening quantity exists as a ledger line, not a bare column.
    await expect(page.getByText("250.00").first()).toBeVisible();
    // "Opening stock" appears twice on the row — as the movement type and as
    // the reason the service records — so take the type column.
    await expect(
      page.getByRole("cell", { name: "Opening stock" }).first(),
    ).toBeVisible();
  });

  test("rejects a duplicate SKU", async ({ page }) => {
    await signIn(page);
    await page.goto("/inventory/new");

    // The DB-inserted fixture, not a SKU an earlier test created — a failure
    // upstream restarts the worker and re-runs `beforeAll`, which would
    // otherwise clear the SKU this test needs to collide with.
    await field(page, "sku").fill(FIXTURE_SKU);
    await field(page, "name").fill("Duplicate");
    await field(page, "costPerUnit").fill("1");
    await page.getByRole("button", { name: "Add material" }).click();

    await expect(page.getByText("That SKU is already in use.")).toBeVisible();
  });

  test("adds and consumes stock through the ledger", async ({ page }) => {
    await signIn(page);
    await openFixture(page);

    // Receive.
    await page.locator("#type").selectOption("PURCHASE");
    await field(page, "amount").fill("100");
    await page.getByRole("button", { name: "Record movement" }).click();
    await expect(page.getByText("Stock movement recorded.")).toBeVisible();

    // Consume.
    await page.locator("#type").selectOption("PRODUCTION_USAGE");
    await field(page, "amount").fill("40");
    await page.getByRole("button", { name: "Record movement" }).click();
    await expect(page.getByText("Stock movement recorded.")).toBeVisible();

    // 500 + 100 − 40. The form only ever took positive amounts; the sign came
    // from the movement type.
    await expect(page.getByText("560.00").first()).toBeVisible();
    await expect(page.getByRole("cell", { name: "+100.00" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "-40.00" })).toBeVisible();
  });

  test("refuses to take out more than is on hand", async ({ page }) => {
    await signIn(page);
    await openFixture(page);

    await page.locator("#type").selectOption("PRODUCTION_USAGE");
    await field(page, "amount").fill("999999");
    await page.getByRole("button", { name: "Record movement" }).click();

    // Reported twice on purpose: once as the form-level alert, once against the
    // field to fix. Assert each specifically — a loose text match would trip
    // Playwright's strict mode, and `getByRole("alert")` also catches Next's
    // route announcer.
    await expect(page.locator("#amount-error")).toContainText(
      /in stock; cannot remove/,
    );
    await expect(
      page.getByText(/in stock; cannot remove/).first(),
    ).toBeVisible();
  });

  test("requires a reason for wastage", async ({ page }) => {
    await signIn(page);
    await openFixture(page);

    await page.locator("#type").selectOption("WASTAGE");
    await field(page, "amount").fill("5");
    await page.getByRole("button", { name: "Record movement" }).click();

    await expect(page.getByText("Check the highlighted fields.")).toBeVisible();
    await expect(
      page.getByText("A reason is required so the ledger explains itself."),
    ).toBeVisible();
  });

  test("reverses a movement without deleting it", async ({ page }) => {
    await signIn(page);
    await openFixture(page);

    await page.locator("#type").selectOption("DAMAGE");
    await field(page, "amount").fill("25");
    await field(page, "reason").fill("Water damage");
    await page.getByRole("button", { name: "Record movement" }).click();
    await expect(page.getByText("Stock movement recorded.")).toBeVisible();

    const damaged = page
      .getByRole("row")
      .filter({ hasText: "Water damage" })
      .first();
    await damaged.getByRole("button", { name: "Reverse" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Reason").fill("Counted again, not damaged");
    await dialog.getByRole("button", { name: "Reverse movement" }).click();

    // Both lines are present and net to zero — nothing was removed.
    await expect(page.getByRole("cell", { name: "-25.00" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "+25.00" })).toBeVisible();
    await expect(page.getByText("Reversed").first()).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "Counted again, not damaged" }),
    ).toBeVisible();
  });

  test("edits details without moving stock", async ({ page }) => {
    await signIn(page);
    await openFixture(page);
    await page.getByRole("link", { name: "Edit" }).click();

    await expect(
      page.getByRole("heading", { name: "Edit material" }),
    ).toBeVisible();

    // There is no quantity field on this form at all: stock cannot be typed in.
    await expect(page.locator("#openingStock")).toHaveCount(0);

    await field(page, "reorderLevel").fill("9999");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page).toHaveURL(/\/inventory\/[0-9a-f-]{36}$/);
    // Reorder level still exceeds stock, so the material reads as low — and
    // stock itself is unchanged by a details edit.
    await expect(page.getByText(/reorder level of 9999\.00/)).toBeVisible();
  });

  test("filters to materials at or below the reorder level", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/inventory?low=1&active=all");

    await expect(page.getByRole("cell", { name: FIXTURE_NAME })).toBeVisible();
    await expect(page.getByText("Low").first()).toBeVisible();
  });

  test("shows an empty state when nothing matches", async ({ page }) => {
    await signIn(page);
    await page.goto("/inventory?q=zzzz-no-such-material");

    await expect(
      page.getByText("No materials match those filters"),
    ).toBeVisible();
  });
});
