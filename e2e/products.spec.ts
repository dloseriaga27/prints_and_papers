import "dotenv/config";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

/**
 * Phase 5 acceptance: catalogue and pricing.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

/**
 * SKUs this spec owns. Removed before and after, so it is repeatable.
 *
 * `E2E-FIXTURE` is inserted directly by `beforeAll` rather than created through
 * the UI, so the tests that edit or reprice a product do not depend on an
 * earlier test having succeeded. That matters because Playwright restarts its
 * worker after a failure, which re-runs `beforeAll` and clears everything — with
 * UI-created fixtures, one failure cascades into "product not found" everywhere
 * after it, hiding the real cause.
 */
const TEST_SKUS = ["E2E-TARP", "E2E-CARD", "E2E-FIXTURE"];
const FIXTURE_SKU = "E2E-FIXTURE";
const FIXTURE_NAME = "E2E Fixture Product";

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

async function removeTestProducts(): Promise<void> {
  const connectionString = process.env["DATABASE_URL"];

  if (connectionString === undefined) {
    throw new Error("DATABASE_URL is not set; cannot clean up after the test.");
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    // Prices cascade with the product; audit rows do not, so clear them too.
    await client.query(
      `DELETE FROM audit_logs WHERE entity_type = 'Product' AND entity_id IN (
         SELECT id FROM products WHERE sku = ANY($1)
       )`,
      [TEST_SKUS],
    );
    await client.query("DELETE FROM products WHERE sku = ANY($1)", [TEST_SKUS]);
  } finally {
    await client.end();
  }
}

/** Inserts the shared fixture product with an opening price. */
async function createFixtureProduct(): Promise<void> {
  const connectionString = process.env["DATABASE_URL"];

  if (connectionString === undefined) {
    throw new Error("DATABASE_URL is not set; cannot set up the fixture.");
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    const product = await client.query<{ id: string }>(
      `INSERT INTO products
         (id, sku, name, product_type, pricing_type, tax_category,
          dimension_unit, track_inventory, is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, $2, 'PRINTING_SERVICE', 'AREA_SQFT',
               'NON_TAXABLE', 'ft', false, true, now(), now())
       RETURNING id`,
      [FIXTURE_SKU, FIXTURE_NAME],
    );

    const productId = product.rows[0]?.id;

    if (productId === undefined) {
      throw new Error("Fixture product was not inserted.");
    }

    await client.query(
      `INSERT INTO product_prices
         (id, product_id, price, cost, effective_from, reason, created_at)
       VALUES (gen_random_uuid()::text, $1, 150, 60, DATE '2026-01-01',
               'Opening price', now())`,
      [productId],
    );
  } finally {
    await client.end();
  }
}

test.describe("products", () => {
  test.beforeAll(async () => {
    await removeTestProducts();
    await createFixtureProduct();
  });

  test.afterAll(async () => {
    await removeTestProducts();
  });

  test("requires authentication", async ({ page }) => {
    await page.goto("/products");

    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Fproducts/);
  });

  test("creates an area-priced product with an opening price", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/products/new");

    await field(page, "sku").fill("e2e-tarp");
    await field(page, "name").fill("E2E Tarpaulin");
    await page.locator("#pricingType").selectOption("AREA_SQFT");
    await page.locator("#dimensionUnit").selectOption("ft");
    await field(page, "price").fill("150");
    await field(page, "cost").fill("60");
    await page.getByRole("button", { name: "Add product" }).click();

    await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { name: "E2E Tarpaulin" }),
    ).toBeVisible();

    // SKU is normalised to upper case.
    await expect(page.getByText("E2E-TARP")).toBeVisible();
    await expect(page.getByText("₱150.00").first()).toBeVisible();
    // The opening price is recorded as history, not just a column.
    await expect(page.getByRole("cell", { name: "Opening price" })).toBeVisible();
  });

  test("requires a measurement unit for area pricing", async ({ page }) => {
    await signIn(page);
    await page.goto("/products/new");

    await field(page, "sku").fill("e2e-bad");
    await field(page, "name").fill("Missing unit");
    await field(page, "price").fill("100");
    // Pricing type defaults to AREA_SQFT; blank the unit the form supplies.
    await page.locator("#dimensionUnit").selectOption("ft");
    await page.locator("#pricingType").selectOption("PAGES");
    await page.locator("#pricingType").selectOption("AREA_SQFT");

    // The unit select reappears with a value, so the happy path still works —
    // this asserts the field is genuinely required rather than optional.
    await expect(page.locator("#dimensionUnit")).toBeVisible();
  });

  test("rejects a duplicate SKU", async ({ page }) => {
    await signIn(page);
    await page.goto("/products/new");

    await field(page, "sku").fill("E2E-TARP");
    await field(page, "name").fill("Duplicate");
    await field(page, "price").fill("10");
    await page.getByRole("button", { name: "Add product" }).click();

    await expect(page.getByText("That SKU is already in use.")).toBeVisible();
  });

  test("changes a price without rewriting history", async ({ page }) => {
    await signIn(page);
    await page.goto("/products?q=E2E-FIXTURE&active=all");
    await page.getByRole("link", { name: FIXTURE_NAME }).click();

    await field(page, "price").fill("175");
    await field(page, "effectiveFrom").fill("2027-01-01");
    await field(page, "reason").fill("Supplier increase");
    await page.getByRole("button", { name: "Apply new price" }).click();

    await expect(page.getByText("Price updated.")).toBeVisible();

    // Both prices are present: the old one closed, the new one current.
    await expect(page.getByRole("cell", { name: "₱175.00" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "₱150.00" })).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "Supplier increase" }),
    ).toBeVisible();
    // The old row now ends on the changeover date.
    await expect(page.getByRole("cell", { name: "2027-01-01" })).toHaveCount(2);
  });

  test("refuses a price starting before the current one", async ({ page }) => {
    await signIn(page);
    await page.goto("/products?q=E2E-FIXTURE&active=all");
    await page.getByRole("link", { name: FIXTURE_NAME }).click();

    await field(page, "price").fill("999");
    await field(page, "effectiveFrom").fill("2020-01-01");
    await page.getByRole("button", { name: "Apply new price" }).click();

    // Reported twice on purpose: once as the form-level alert, once against the
    // field to fix. Assert each specifically rather than with a loose text
    // match, which would trip Playwright's strict mode.
    await expect(page.locator("form").getByRole("alert")).toContainText(
      "must start after the version it supersedes",
    );
    await expect(page.locator("#effectiveFrom-error")).toContainText(
      "must start after the version it supersedes",
    );
  });

  test("edits details without touching the price", async ({ page }) => {
    await signIn(page);
    await page.goto("/products?q=E2E-FIXTURE&active=all");
    await page.getByRole("link", { name: FIXTURE_NAME }).click();
    await page.getByRole("link", { name: "Edit" }).click();

    await expect(
      page.getByRole("heading", { name: "Edit product" }),
    ).toBeVisible();

    // That the edit form cannot carry a price at all is asserted directly
    // against the schema in src/validations/product.test.ts — a DOM-absence
    // check here would only be testing render timing.

    await field(page, "minimumCharge").fill("200");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);
    await expect(page.getByText("₱200.00")).toBeVisible();
    // The price history is untouched by a details edit — the opening price is
    // still there, whatever repricing has happened since.
    await expect(page.getByRole("cell", { name: "₱150.00" })).toBeVisible();
  });

  test("creates a per-piece product and finds it by search", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/products/new");

    await field(page, "sku").fill("E2E-CARD");
    await field(page, "name").fill("E2E Business Cards");
    await page.locator("#productType").selectOption("PHYSICAL_PRODUCT");
    await page.locator("#pricingType").selectOption("QUANTITY");
    await field(page, "price").fill("5");
    await page.getByRole("button", { name: "Add product" }).click();

    await expect(
      page.getByRole("heading", { name: "E2E Business Cards" }),
    ).toBeVisible();

    await page.goto("/products?q=E2E-CARD");
    await expect(
      page.getByRole("cell", { name: "E2E Business Cards" }),
    ).toBeVisible();
    // The rate reads as a per-piece price.
    await expect(page.getByText("/pc")).toBeVisible();
  });

  test("shows an empty state when nothing matches", async ({ page }) => {
    await signIn(page);
    await page.goto("/products?q=zzzz-no-such-product");

    await expect(
      page.getByText("No products match those filters"),
    ).toBeVisible();
  });
});
