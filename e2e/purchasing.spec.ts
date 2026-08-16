import "dotenv/config";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

/**
 * Phase 7 acceptance: suppliers, purchase orders and receiving.
 *
 * The scenario that matters is the last one: receiving a delivery must move
 * stock through the Phase 6 ledger, not by editing a quantity.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

/** Test data this spec owns. Cleared before and after, so it is repeatable. */
const SUPPLIER_NAMES = ["E2E Supply Co", "E2E Fixture Supplier", "Duplicate Co"];
const FIXTURE_SUPPLIER = "E2E Fixture Supplier";
const MATERIAL_SKU = "E2E-PO-MATERIAL";
const MATERIAL_NAME = "E2E Purchasing Material";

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

/**
 * Tears down in dependency order.
 *
 * Nothing cascades from materials or suppliers on purpose — a supplier with
 * orders against it cannot be deleted, which is the point.
 */
async function removeTestData(): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `DELETE FROM audit_logs
        WHERE entity_type IN ('Supplier', 'PurchaseOrder', 'Material')
          AND entity_id IN (
            SELECT id FROM suppliers WHERE company_name = ANY($1)
            UNION ALL
            SELECT po.id FROM purchase_orders po
              JOIN suppliers s ON s.id = po.supplier_id
             WHERE s.company_name = ANY($1)
            UNION ALL
            SELECT id FROM materials WHERE sku = $2
          )`,
      [SUPPLIER_NAMES, MATERIAL_SKU],
    );
    await client.query(
      `DELETE FROM inventory_movements
        WHERE material_id IN (SELECT id FROM materials WHERE sku = $1)`,
      [MATERIAL_SKU],
    );
    await client.query(
      `DELETE FROM purchase_order_items
        WHERE purchase_order_id IN (
          SELECT po.id FROM purchase_orders po
            JOIN suppliers s ON s.id = po.supplier_id
           WHERE s.company_name = ANY($1)
        )
        OR material_id IN (SELECT id FROM materials WHERE sku = $2)`,
      [SUPPLIER_NAMES, MATERIAL_SKU],
    );
    await client.query(
      `DELETE FROM purchase_orders
        WHERE supplier_id IN (SELECT id FROM suppliers WHERE company_name = ANY($1))`,
      [SUPPLIER_NAMES],
    );
    await client.query("DELETE FROM suppliers WHERE company_name = ANY($1)", [
      SUPPLIER_NAMES,
    ]);
    await client.query("DELETE FROM materials WHERE sku = $1", [MATERIAL_SKU]);
  });
}

/**
 * Inserts the shared fixtures directly.
 *
 * As in the products and inventory specs: Playwright restarts its worker after
 * a failure, which re-runs `beforeAll`. UI-created fixtures would turn one
 * failure into a cascade of "not found" everywhere after it.
 */
async function createFixtures(): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `INSERT INTO suppliers (id, supplier_code, company_name, contact_person,
                              phone, city, is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, 'S-E2E01', $1, 'Fixture Contact',
               '0917 000 0000', 'Legazpi', true, now(), now())`,
      [FIXTURE_SUPPLIER],
    );

    await client.query(
      `INSERT INTO materials (id, sku, name, category, unit, cost_per_unit,
                              reorder_level, is_active, created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, $2, 'Testing', 'SHEET', 5.00, 0,
               true, now(), now())`,
      [MATERIAL_SKU, MATERIAL_NAME],
    );
  });
}

/** Stock on hand, read straight from the ledger rather than through the UI. */
async function stockOnHand(): Promise<number> {
  return withDb(async (client) => {
    const result = await client.query<{ total: string | null }>(
      `SELECT COALESCE(SUM(m.quantity), 0)::text AS total
         FROM inventory_movements m
         JOIN materials mat ON mat.id = m.material_id
        WHERE mat.sku = $1`,
      [MATERIAL_SKU],
    );

    return Number(result.rows[0]?.total ?? "0");
  });
}

/** Raises a draft order for the fixture material and returns its URL. */
async function createDraft(
  page: import("@playwright/test").Page,
  quantity: string,
  unitCost: string,
): Promise<void> {
  await page.goto("/purchasing/new");
  await page.locator("#supplierId").selectOption({ label: FIXTURE_SUPPLIER });
  await page
    .locator("#items-0-material")
    .selectOption({ label: `${MATERIAL_NAME} (${MATERIAL_SKU})` });
  await field(page, "items-0-quantity").fill(quantity);
  await field(page, "items-0-cost").fill(unitCost);
  await page.getByRole("button", { name: "Create draft" }).click();

  await expect(page).toHaveURL(/\/purchasing\/[0-9a-f-]{36}$/);
}

test.describe("purchasing", () => {
  test.beforeAll(async () => {
    await removeTestData();
    await createFixtures();
  });

  test.afterAll(async () => {
    await removeTestData();
  });

  test("requires authentication", async ({ page }) => {
    await page.goto("/suppliers");

    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Fsuppliers/);
  });

  test("creates a supplier with a server-allocated code", async ({ page }) => {
    await signIn(page);
    await page.goto("/suppliers/new");

    await field(page, "companyName").fill("E2E Supply Co");
    await field(page, "contactPerson").fill("Maria Santos");
    await field(page, "email").fill("orders@e2esupply.test");
    await field(page, "city").fill("Daraga");
    await page.getByRole("button", { name: "Add supplier" }).click();

    await expect(page).toHaveURL(/\/suppliers\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { name: "E2E Supply Co" }),
    ).toBeVisible();

    // The code comes from the sequence, not from anything typed in.
    await expect(page.getByText(/^S-\d{5}$/)).toBeVisible();
    await expect(page.getByText("Maria Santos")).toBeVisible();
  });

  test("rejects an invalid email", async ({ page }) => {
    await signIn(page);
    await page.goto("/suppliers/new");

    await field(page, "companyName").fill("Duplicate Co");
    await field(page, "email").fill("not-an-email");
    await page.getByRole("button", { name: "Add supplier" }).click();

    await expect(page.locator("#email-error")).toContainText(
      "Enter a valid email address",
    );
  });

  test("creates a draft purchase order with server-computed totals", async ({
    page,
  }) => {
    await signIn(page);
    await createDraft(page, "1000", "20");

    // PROJECT_SPEC.md §46: 1,000 at ₱20 = ₱20,000. The browser never sent this.
    await expect(page.getByText("₱20,000.00").first()).toBeVisible();
    await expect(page.getByText("Draft").first()).toBeVisible();
    // Input tax is zero for a non-VAT buyer.
    await expect(page.getByRole("definition").filter({ hasText: "₱0.00" })).toHaveCount(1);
  });

  test("does not offer receiving on a draft", async ({ page }) => {
    await signIn(page);
    await createDraft(page, "10", "5");

    await expect(page.getByText("Receive stock")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Mark as ordered" }),
    ).toBeVisible();
  });

  test("receives a delivery and moves stock through the ledger", async ({
    page,
  }) => {
    const before = await stockOnHand();

    await signIn(page);
    await createDraft(page, "100", "7.50");

    await page.getByRole("button", { name: "Mark as ordered" }).click();
    await expect(page.getByText("Ordered").first()).toBeVisible();

    // Partial delivery: 40 of 100.
    await page.getByLabel(/Arriving now/).fill("40");
    await page.getByRole("button", { name: "Receive stock" }).click();
    await expect(page.getByText("Stock received on 1 line.")).toBeVisible();
    await expect(page.getByText("Partially received").first()).toBeVisible();

    expect(await stockOnHand()).toBe(before + 40);

    // The rest.
    await page.getByLabel(/Arriving now/).fill("60");
    await page.getByRole("button", { name: "Receive stock" }).click();
    await expect(
      page.getByText("Everything on this order has now been received"),
    ).toBeVisible();

    expect(await stockOnHand()).toBe(before + 100);

    // Fully received: the receiving form is gone and the order is closed.
    await page.reload();
    await expect(page.getByText("Received").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Receive stock" }),
    ).toHaveCount(0);

    // The movements are on the material's ledger, referencing this order.
    await page.goto(`/inventory?q=${MATERIAL_SKU}&active=all`);
    await page.getByRole("link", { name: MATERIAL_NAME }).click();
    await expect(
      page.getByRole("cell", { name: "Purchase received" }).first(),
    ).toBeVisible();
    await expect(page.getByRole("cell", { name: "+40.00" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "+60.00" })).toBeVisible();
  });

  test("refuses to receive more than was ordered", async ({ page }) => {
    await signIn(page);
    await createDraft(page, "10", "1");

    await page.getByRole("button", { name: "Mark as ordered" }).click();
    await expect(page.getByText("Ordered").first()).toBeVisible();

    const before = await stockOnHand();

    await page.getByLabel(/Arriving now/).fill("11");
    await page.getByRole("button", { name: "Receive stock" }).click();

    await expect(page.getByText(/Only .* outstanding on that line/)).toBeVisible();
    // Nothing was written: the whole receipt is one transaction.
    expect(await stockOnHand()).toBe(before);
  });

  test("cannot edit an order once it has been sent to the supplier", async ({
    page,
  }) => {
    await signIn(page);
    await createDraft(page, "5", "2");

    const url = page.url();

    await page.getByRole("button", { name: "Mark as ordered" }).click();
    await expect(page.getByText("Ordered").first()).toBeVisible();

    // The edit button is gone...
    await expect(page.getByRole("link", { name: "Edit" })).toHaveCount(0);

    // ...and the route redirects rather than showing a form that cannot save.
    await page.goto(`${url}/edit`);
    await expect(page).toHaveURL(/\/purchasing\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { name: "Edit purchase order" }),
    ).toHaveCount(0);
  });

  test("cancels an order with a reason", async ({ page }) => {
    await signIn(page);
    await createDraft(page, "3", "4");

    await page.getByRole("button", { name: "Cancel order" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Reason").fill("Supplier out of stock");
    await dialog.getByRole("button", { name: "Cancel order" }).click();

    await expect(page.getByText("Supplier out of stock")).toBeVisible();
    await expect(page.getByText("Cancelled").first()).toBeVisible();
    // Terminal: nothing further can be done with it.
    await expect(
      page.getByRole("button", { name: "Mark as ordered" }),
    ).toHaveCount(0);
  });

  test("filters purchase orders by supplier and keeps the filter", async ({
    page,
  }) => {
    await signIn(page);
    await createDraft(page, "2", "3");

    await page.goto("/purchasing");
    await page.locator("#supplier").selectOption({ label: FIXTURE_SUPPLIER });
    await page.getByRole("button", { name: "Apply" }).click();

    // Every row belongs to the chosen supplier, and the select still shows it.
    await expect(
      page.getByRole("cell", { name: FIXTURE_SUPPLIER }).first(),
    ).toBeVisible();
    await expect(page.locator("#supplier")).not.toHaveValue("");
  });

  test("shows an empty state when nothing matches", async ({ page }) => {
    await signIn(page);
    await page.goto("/purchasing?q=zzzz-no-such-order");

    await expect(
      page.getByText("No purchase orders match those filters"),
    ).toBeVisible();
  });
});
