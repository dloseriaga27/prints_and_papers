import "dotenv/config";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

/**
 * Phase 14 acceptance: marketplace integrations.
 *
 * The property that matters is idempotency — a marketplace that delivers the
 * same order twice must produce one internal order — and the refusal of
 * anything that cannot be verified.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

const EXTERNAL_ID = "E2E-SHP-0001";
const PRODUCT_SKU = "E2E-MKT-PIN";
const PRODUCT_NAME = "E2E Marketplace Pin";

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
    const external = await client.query<{ order_id: string | null }>(
      "SELECT order_id FROM external_orders WHERE external_id LIKE 'E2E-%'",
    );
    const orderIds = external.rows
      .map((row) => row.order_id)
      .filter((id): id is string => id !== null);

    await client.query("DELETE FROM external_orders WHERE external_id LIKE 'E2E-%'");

    if (orderIds.length > 0) {
      await client.query("DELETE FROM payments WHERE order_id = ANY($1)", [orderIds]);
      await client.query("DELETE FROM sales_documents WHERE order_id = ANY($1)", [
        orderIds,
      ]);
      await client.query("DELETE FROM orders WHERE id = ANY($1)", [orderIds]);
    }

    await client.query("DELETE FROM products WHERE sku = $1", [PRODUCT_SKU]);
    // Leave the channels as the shop had them.
    await client.query(
      "UPDATE integration_accounts SET is_enabled = false, webhook_secret = NULL WHERE channel = 'SHOPEE'",
    );
  });
}

async function createFixtures(): Promise<void> {
  await withDb(async (client) => {
    const product = await client.query<{ id: string }>(
      `INSERT INTO products
         (id, sku, name, product_type, pricing_type, tax_category,
          track_inventory, is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, $2, 'PHYSICAL_PRODUCT', 'QUANTITY',
               'NON_TAXABLE', false, true, now(), now())
       RETURNING id`,
      [PRODUCT_SKU, PRODUCT_NAME],
    );

    const productId = product.rows[0]?.id;

    if (productId === undefined) {
      throw new Error("Fixture product was not inserted.");
    }

    await client.query(
      `INSERT INTO product_prices
         (id, product_id, price, cost, effective_from, reason, created_at)
       VALUES (gen_random_uuid()::text, $1, 30, 12, DATE '2026-01-01',
               'Opening price', now())`,
      [productId],
    );
  });
}

/** The normalised payload the adapter accepts. */
function payload(externalId: string, unitPrice = "25", total = "250"): string {
  return JSON.stringify({
    externalId,
    buyer: { name: "Ana R.", phone: "0917*****34" },
    lines: [
      { sku: PRODUCT_SKU, name: PRODUCT_NAME, quantity: "10", unitPrice },
    ],
    total,
  });
}

async function enableShopee(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/integrations");
  await page.locator("#SHOPEE-secret").fill("e2e-shared-secret");
  await page
    .getByRole("checkbox", { name: /Accept orders from Shopee/ })
    .check();
  await page
    .locator("form")
    .filter({ has: page.locator("#SHOPEE-secret") })
    .getByRole("button", { name: "Save" })
    .click();
  await expect(page.getByText(/Shopee is enabled/)).toBeVisible();
}

async function importOnce(
  page: import("@playwright/test").Page,
  body: string,
): Promise<void> {
  await page.goto("/integrations");
  await page.locator("#import-channel").selectOption("SHOPEE");
  await page.locator("#import-payload").fill(body);
  await page.getByRole("button", { name: "Import order" }).click();
}

test.describe("integrations", () => {
  test.beforeAll(async () => {
    await removeTestData();
    await createFixtures();
  });

  test.afterAll(async () => {
    await removeTestData();
  });

  test("requires authentication", async ({ page }) => {
    await page.goto("/integrations");

    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Fintegrations/);
  });

  test("says plainly that nothing is connected", async ({ page }) => {
    await signIn(page);
    await page.goto("/integrations");

    await expect(
      page.getByText("Nothing here talks to Shopee or TikTok Shop yet."),
    ).toBeVisible();
    await expect(page.getByText("No channel is connected")).toBeVisible();
  });

  test("refuses to enable a channel with no secret", async ({ page }) => {
    await signIn(page);
    await page.goto("/integrations");

    await page
      .getByRole("checkbox", { name: /Accept orders from TikTok Shop/ })
      .check();
    // Scoped by the channel's own secret field — a placeholder is not text
    // content, so filtering on one matches nothing.
    await page
      .locator("form")
      .filter({ has: page.locator("#TIKTOK_SHOP-secret") })
      .getByRole("button", { name: "Save" })
      .click();

    // Without a secret nothing arriving at the endpoint can be verified.
    await expect(
      page.getByText(/webhook secret is required before a channel can be enabled/),
    ).toBeVisible();
  });

  test("imports a marketplace order at the marketplace's prices", async ({
    page,
  }) => {
    await signIn(page);
    await enableShopee(page);
    await importOnce(page, payload(EXTERNAL_ID));

    await expect(page.getByText(/Imported as SO-/)).toBeVisible();

    await page.goto("/integrations");
    await expect(page.getByRole("cell", { name: EXTERNAL_ID })).toBeVisible();
    await expect(page.getByText("IMPORTED").first()).toBeVisible();

    // ₱25 from the payload, not the ₱30 in the catalogue: the money already
    // changed hands on the marketplace, and re-pricing would contradict the
    // payout report.
    await page.getByRole("link", { name: /^SO-/ }).first().click();
    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
    await expect(page.getByText("₱250.00").first()).toBeVisible();
    await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  });

  test("the same order twice creates one order", async ({ page }) => {
    await signIn(page);
    await enableShopee(page);

    await importOnce(page, payload(EXTERNAL_ID));
    await expect(page.getByText(/Imported as SO-|Already imported/)).toBeVisible();

    // Every marketplace redelivers. This is the property the whole pipeline
    // exists to guarantee.
    await importOnce(page, payload(EXTERNAL_ID));
    await expect(
      page.getByText(/Already imported as SO-\d+\. Nothing was created\./),
    ).toBeVisible();

    await expect(
      page.getByRole("cell", { name: EXTERNAL_ID }),
    ).toHaveCount(1);
  });

  test("refuses a payload whose lines do not add up", async ({ page }) => {
    await signIn(page);
    await enableShopee(page);

    // 10 x 25 = 250, but the marketplace claims 999 — the adapter has misread
    // something, and importing it would put a wrong figure into the books.
    await importOnce(page, payload("E2E-SHP-MISMATCH", "25", "999"));

    await expect(
      page.getByText(/lines add up to 250\.00\. Nothing was imported\./),
    ).toBeVisible();
  });

  test("keeps a failed payload so it can be retried", async ({ page }) => {
    await signIn(page);
    await enableShopee(page);
    await importOnce(page, payload("E2E-SHP-RETRY", "25", "999"));

    // Wait for the failure to land before navigating: leaving the page
    // mid-action aborts it, and the payload would still read as RECEIVED.
    // Scoped to the alert — the table below lists earlier failures whose error
    // text says the same thing, and matching one of those waits for nothing.
    await expect(
      page.getByRole("alert").filter({ hasText: /Nothing was imported/ }),
    ).toBeVisible();

    await page.goto("/integrations");
    const row = page.getByRole("row").filter({ hasText: "E2E-SHP-RETRY" });

    await expect(row.getByText("FAILED")).toBeVisible();
    // The customer has already paid; losing the order is not an option.
    await expect(row.getByRole("button", { name: "Retry" })).toBeVisible();
  });

  test("refuses a malformed payload without inventing a shape", async ({
    page,
  }) => {
    await signIn(page);
    await enableShopee(page);
    await importOnce(page, JSON.stringify({ externalId: "E2E-SHP-BAD" }));

    await expect(page.getByText(/lines/).first()).toBeVisible();
  });

  test("the webhook refuses an unsigned request", async ({ request }) => {
    const response = await request.post("/api/integrations/SHOPEE/webhook", {
      headers: { "content-type": "application/json" },
      data: JSON.parse(payload("E2E-SHP-UNSIGNED")),
    });

    // The signature is the whole of the authentication on that endpoint.
    expect(response.status()).toBe(401);
  });

  test("the webhook refuses an unknown channel", async ({ request }) => {
    const response = await request.post("/api/integrations/LAZADA/webhook", {
      headers: { "content-type": "application/json" },
      data: {},
    });

    expect(response.status()).toBe(404);
  });
});
