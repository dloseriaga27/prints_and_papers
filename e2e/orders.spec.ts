import "dotenv/config";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

/**
 * Phase 8 acceptance: orders and the production workflow.
 *
 * The scenarios that matter are the ones the status machine exists for: a legal
 * path through the shop, an illegal jump that is simply not offered, a hold
 * that resumes where it left off, and totals the browser never supplied.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

const CUSTOMER_NAME = "E2E Orders Customer";
const CUSTOMER_CODE = "C-E2E9";
const PRODUCT_SKU = "E2E-ORDER-TARP";
const PRODUCT_NAME = "E2E Order Tarpaulin";
/** The picker shows `displayName (customerCode)`. */
const CUSTOMER_OPTION = `${CUSTOMER_NAME} (${CUSTOMER_CODE})`;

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

/** Tears down in dependency order — nothing here cascades from a customer. */
async function removeTestData(): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `DELETE FROM audit_logs
        WHERE entity_type = 'Order'
          AND entity_id IN (
            SELECT o.id FROM orders o
              JOIN customers c ON c.id = o.customer_id
             WHERE c.company_name = $1
          )`,
      [CUSTOMER_NAME],
    );
    await client.query(
      `DELETE FROM orders
        WHERE customer_id IN (SELECT id FROM customers WHERE company_name = $1)`,
      [CUSTOMER_NAME],
    );
    await client.query("DELETE FROM customers WHERE company_name = $1", [
      CUSTOMER_NAME,
    ]);
    await client.query("DELETE FROM products WHERE sku = $1", [PRODUCT_SKU]);
  });
}

/**
 * Inserts the customer and a priced product directly.
 *
 * As in the other specs: Playwright restarts its worker after a failure, which
 * re-runs `beforeAll`. UI-created fixtures would turn one failure into a
 * cascade of "not found" everywhere after it.
 */
async function createFixtures(): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `INSERT INTO customers (id, customer_code, type, company_name, phone,
                              status, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, 'BUSINESS', $2, '0917 111 2222',
               'ACTIVE', now(), now())`,
      [CUSTOMER_CODE, CUSTOMER_NAME],
    );

    const product = await client.query<{ id: string }>(
      `INSERT INTO products
         (id, sku, name, product_type, pricing_type, tax_category,
          dimension_unit, track_inventory, is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, $2, 'PRINTING_SERVICE', 'AREA_SQFT',
               'NON_TAXABLE', 'ft', false, true, now(), now())
       RETURNING id`,
      [PRODUCT_SKU, PRODUCT_NAME],
    );

    const productId = product.rows[0]?.id;

    if (productId === undefined) {
      throw new Error("Fixture product was not inserted.");
    }

    // ₱150 per sq.ft. — PROJECT_SPEC.md's worked example.
    await client.query(
      `INSERT INTO product_prices
         (id, product_id, price, cost, effective_from, reason, created_at)
       VALUES (gen_random_uuid()::text, $1, 150, 60, DATE '2026-01-01',
               'Opening price', now())`,
      [productId],
    );
  });
}

/** Raises a 3ft × 4ft order and lands on its detail page. */
async function createOrder(
  page: import("@playwright/test").Page,
  options: { rush?: boolean } = {},
): Promise<void> {
  await page.goto("/orders/new");
  await page.locator("#customerId").selectOption({ label: CUSTOMER_OPTION });
  await page
    .locator("#items-0-product")
    .selectOption({ label: `${PRODUCT_NAME} (${PRODUCT_SKU})` });
  await field(page, "items-0-quantity").fill("1");
  await field(page, "items-0-width").fill("3");
  await field(page, "items-0-height").fill("4");

  if (options.rush === true) {
    await page.locator("#priority").selectOption("RUSH");
  }

  await page.getByRole("button", { name: "Create quote" }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
}

/** Clicks a status button and waits for the change to land. */
async function moveTo(
  page: import("@playwright/test").Page,
  label: string,
): Promise<void> {
  await page.getByRole("button", { name: label }).click();
  await expect(page.getByText("Status updated.")).toBeVisible();
}

test.describe("orders", () => {
  test.beforeAll(async () => {
    await removeTestData();
    await createFixtures();
  });

  test.afterAll(async () => {
    await removeTestData();
  });

  test("requires authentication", async ({ page }) => {
    await page.goto("/orders");

    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Forders/);
  });

  test("prices an order on the server from the catalogue", async ({ page }) => {
    await signIn(page);
    await createOrder(page);

    // 3 ft × 4 ft = 12 sq.ft. at ₱150 = ₱1,800 (PROJECT_SPEC.md §45). The
    // browser posted measurements only — no price, no total.
    await expect(page.getByText("₱1,800.00").first()).toBeVisible();
    await expect(page.getByText("Quote").first()).toBeVisible();
    await expect(page.getByText("12 sq.ft.")).toBeVisible();
  });

  test("applies a line discount without trusting the browser", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/orders/new");
    await page.locator("#customerId").selectOption({ label: CUSTOMER_OPTION });
    await page
      .locator("#items-0-product")
      .selectOption({ label: `${PRODUCT_NAME} (${PRODUCT_SKU})` });
    await field(page, "items-0-quantity").fill("1");
    await field(page, "items-0-width").fill("3");
    await field(page, "items-0-height").fill("4");
    await page.locator("#items-0-discountType").selectOption("PERCENTAGE");
    await field(page, "items-0-discountValue").fill("10");
    await page.getByRole("button", { name: "Create quote" }).click();

    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
    // ₱1,800 less 10% = ₱1,620, computed by the engine.
    await expect(page.getByText("₱1,620.00").first()).toBeVisible();
    await expect(page.getByText("-₱180.00").first()).toBeVisible();
  });

  test("records the order's creation as the first line of its history", async ({
    page,
  }) => {
    await signIn(page);
    await createOrder(page);

    await expect(page.getByRole("cell", { name: "Order created" })).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "Quote", exact: true }),
    ).toBeVisible();
  });

  test("walks the shop floor and records every move", async ({ page }) => {
    await signIn(page);
    await createOrder(page);

    await moveTo(page, "Move to pending payment");
    await moveTo(page, "Move to paid");
    await moveTo(page, "Move to for design");
    await moveTo(page, "Move to design approved");
    await moveTo(page, "Move to for printing");
    await moveTo(page, "Move to printing");
    await moveTo(page, "Move to quality check");
    await moveTo(page, "Move to ready for pickup");
    await moveTo(page, "Move to completed");

    await expect(page.getByText("Completed").first()).toBeVisible();
    // Every move is on the record, not just the final status.
    await expect(
      page.getByRole("cell", { name: "Ready for pickup → Completed" }),
    ).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "Quality check → Ready for pickup" }),
    ).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "For design → Design approved" }),
    ).toBeVisible();

    // A completed order can only be refunded — nothing else is offered.
    await expect(
      page.getByRole("button", { name: "Move to printing" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Move to refunded" }),
    ).toBeVisible();
  });

  test("does not offer illegal jumps", async ({ page }) => {
    await signIn(page);
    await createOrder(page);

    // A fresh quote cannot go straight to printing or pickup.
    await expect(
      page.getByRole("button", { name: "Move to printing" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Move to ready for pickup" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Move to completed" }),
    ).toHaveCount(0);

    // What it can do.
    await expect(
      page.getByRole("button", { name: "Move to pending payment" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Move to for design" }),
    ).toBeVisible();
  });

  test("holds a job and resumes it where it left off", async ({ page }) => {
    await signIn(page);
    await createOrder(page);

    await moveTo(page, "Move to pending payment");
    await moveTo(page, "Move to paid");
    await moveTo(page, "Move to for printing");
    await moveTo(page, "Move to printing");

    await page.getByRole("button", { name: "Put on hold" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Reason").fill("Waiting on ink delivery");
    await dialog.getByRole("button", { name: "Put on hold" }).click();

    await expect(page.getByText("On hold").first()).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "Waiting on ink delivery" }),
    ).toBeVisible();

    // Resuming returns it to printing, read from the history — not to a
    // default the UI picked.
    await page.getByRole("button", { name: "Resume" }).click();
    await expect(page.getByText("Hold lifted.")).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "On hold → Printing" }),
    ).toBeVisible();
  });

  test("requires a reason to cancel, and cancelling is final", async ({
    page,
  }) => {
    await signIn(page);
    await createOrder(page);

    await page.getByRole("button", { name: "Cancel order" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Reason").fill("Customer changed their mind");
    await dialog.getByRole("button", { name: "Cancel order" }).click();

    await expect(page.getByText("Cancelled").first()).toBeVisible();
    await expect(
      page.getByText("Customer changed their mind").first(),
    ).toBeVisible();
    await expect(
      page.getByText("This order is finished. Nothing further can happen to it."),
    ).toBeVisible();
  });

  test("stops editing once the order leaves quoting", async ({ page }) => {
    await signIn(page);
    await createOrder(page);

    const url = page.url();

    await moveTo(page, "Move to pending payment");
    await moveTo(page, "Move to paid");

    // The edit button is gone...
    await expect(page.getByRole("link", { name: "Edit" })).toHaveCount(0);

    // ...and the route redirects rather than showing a form that cannot save.
    await page.goto(`${url}/edit`);
    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { name: "Edit order" }),
    ).toHaveCount(0);
  });

  test("shows a job on the production board once it reaches the floor", async ({
    page,
  }) => {
    await signIn(page);
    await createOrder(page, { rush: true });

    await moveTo(page, "Move to pending payment");
    await moveTo(page, "Move to paid");
    await moveTo(page, "Move to for design");

    await page.goto("/orders/board");

    const column = page.getByRole("region", { name: "For design" });
    await expect(column.getByText(CUSTOMER_NAME).first()).toBeVisible();
    await expect(column.getByText("Rush").first()).toBeVisible();
    await expect(column.getByText(PRODUCT_NAME).first()).toBeVisible();
  });

  test("keeps quotes off the production board", async ({ page }) => {
    await signIn(page);
    await createOrder(page);

    await page.goto("/orders/board");

    // A quote nobody has accepted is not work in the shop.
    await expect(
      page.getByRole("region", { name: "For design" }),
    ).toBeVisible();
    await expect(page.getByText("Quote")).toHaveCount(0);
  });

  test("filters the order list by status", async ({ page }) => {
    await signIn(page);
    await page.goto("/orders?status=QUOTE");

    await expect(page.locator("#status")).toHaveValue("QUOTE");
    await expect(
      page.getByRole("cell", { name: CUSTOMER_NAME }).first(),
    ).toBeVisible();
  });

  test("shows an empty state when nothing matches", async ({ page }) => {
    await signIn(page);
    await page.goto("/orders?q=zzzz-no-such-order");

    await expect(
      page.getByText("No orders match those filters"),
    ).toBeVisible();
  });
});
