import "dotenv/config";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

/**
 * Phase 10 acceptance: finance.
 *
 * The scenarios that matter are the ones the rules exist for: a deposit and
 * then a balance settling one order, a refund that never touches the payment it
 * answers to, and the refusals that stop money being recorded that did not
 * move.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

const CUSTOMER_NAME = "E2E Finance Customer";
const CUSTOMER_CODE = "C-E2E7";
const CUSTOMER_OPTION = `${CUSTOMER_NAME} (${CUSTOMER_CODE})`;
const PRODUCT_SKU = "E2E-FIN-TARP";
const PRODUCT_NAME = "E2E Finance Tarpaulin";
const EXPENSE_PAYEE = "E2E Albay Electric";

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

/** Tears down in dependency order — refunds and payments block order deletes. */
async function removeTestData(): Promise<void> {
  await withDb(async (client) => {
    const orders = await client.query<{ id: string }>(
      `SELECT o.id FROM orders o
         JOIN customers c ON c.id = o.customer_id
        WHERE c.company_name = $1`,
      [CUSTOMER_NAME],
    );
    const ids = orders.rows.map((row) => row.id);

    const expenses = await client.query<{ id: string }>(
      "SELECT id FROM expenses WHERE payee = $1",
      [EXPENSE_PAYEE],
    );
    const auditIds = [...ids, ...expenses.rows.map((row) => row.id)];

    if (auditIds.length > 0) {
      // Scoped to this spec's own rows — audit is append-only and everyone
      // else's entries have to survive.
      await client.query("DELETE FROM audit_logs WHERE entity_id = ANY($1)", [
        auditIds,
      ]);
    }

    if (ids.length > 0) {
      await client.query("DELETE FROM refunds WHERE order_id = ANY($1)", [ids]);
      await client.query("DELETE FROM payments WHERE order_id = ANY($1)", [ids]);
      await client.query("DELETE FROM sales_documents WHERE order_id = ANY($1)", [
        ids,
      ]);
      await client.query("DELETE FROM orders WHERE id = ANY($1)", [ids]);
    }

    await client.query("DELETE FROM customers WHERE company_name = $1", [
      CUSTOMER_NAME,
    ]);
    await client.query("DELETE FROM products WHERE sku = $1", [PRODUCT_SKU]);
    await client.query("DELETE FROM expenses WHERE payee = $1", [EXPENSE_PAYEE]);
  });
}

async function createFixtures(): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `INSERT INTO customers (id, customer_code, type, company_name, status,
                              created_at, updated_at)
       VALUES (gen_random_uuid()::text, $1, 'BUSINESS', $2, 'ACTIVE',
               now(), now())`,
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

    await client.query(
      `INSERT INTO product_prices
         (id, product_id, price, cost, effective_from, reason, created_at)
       VALUES (gen_random_uuid()::text, $1, 150, 60, DATE '2026-01-01',
               'Opening price', now())`,
      [productId],
    );
  });
}

/** Rings up a ₱1,800 sale at the counter, paying only a deposit. */
async function sellWithDeposit(
  page: import("@playwright/test").Page,
  deposit: string,
): Promise<void> {
  await page.goto("/pos");
  await page.locator("#pos-customer").selectOption({ label: CUSTOMER_OPTION });
  await field(page, "pos-search").fill(PRODUCT_SKU);
  await page.getByRole("button", { name: new RegExp(PRODUCT_NAME) }).click();
  await field(page, "cart-0-width").fill("3");
  await field(page, "cart-0-height").fill("4");
  await field(page, "tender-0-amount").fill(deposit);
  await page.getByRole("button", { name: "Complete sale" }).click();
  await expect(page.getByText(/Deposit taken/)).toBeVisible();
  await page.getByRole("link", { name: "View order" }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
}

/** Rings up a ₱1,800 sale paid in full. */
async function sellInFull(
  page: import("@playwright/test").Page,
): Promise<void> {
  await page.goto("/pos");
  await page.locator("#pos-customer").selectOption({ label: CUSTOMER_OPTION });
  await field(page, "pos-search").fill(PRODUCT_SKU);
  await page.getByRole("button", { name: new RegExp(PRODUCT_NAME) }).click();
  await field(page, "cart-0-width").fill("3");
  await field(page, "cart-0-height").fill("4");
  await page.getByRole("button", { name: "Exact amount" }).click();
  await page.getByRole("button", { name: "Complete sale" }).click();
  await expect(page.getByText(/Paid in full/)).toBeVisible();
  await page.getByRole("link", { name: "View order" }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
}

test.describe("finance", () => {
  test.beforeAll(async () => {
    await removeTestData();
    await createFixtures();
  });

  test.afterAll(async () => {
    await removeTestData();
  });

  test("requires authentication", async ({ page }) => {
    await page.goto("/finance/expenses");

    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Ffinance%2Fexpenses/);
  });

  test("settles a deposit with a later payment", async ({ page }) => {
    await signIn(page);
    await sellWithDeposit(page, "500");

    // ₱1,800 total, ₱500 taken — ₱1,300 still owed.
    await expect(page.getByText("Deposit paid").first()).toBeVisible();
    await expect(page.getByText("₱1,300.00").first()).toBeVisible();

    // The balance is prefilled, because settling in full is the common case.
    await expect(field(page, "payment-amount")).toHaveValue("1300.00");
    await page.getByRole("button", { name: "Record payment" }).click();

    await expect(
      page.getByText("Payment recorded. This order is now settled."),
    ).toBeVisible();

    await page.reload();

    // Two payments against one order, and the status follows. Exact, because
    // "Deposit paid" contains "Paid".
    await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
    // The history keeps both hops — quote → deposit → paid — so "Deposit paid"
    // is still on the page, and should be.
    await expect(
      page.getByRole("cell", { name: "Deposit paid → Paid" }),
    ).toBeVisible();
  });

  test("refuses to take more than is outstanding", async ({ page }) => {
    await signIn(page);
    await sellWithDeposit(page, "500");

    await field(page, "payment-amount").fill("1400");
    await page.getByRole("button", { name: "Record payment" }).click();

    // Reported twice on purpose: once as the form alert, once against the field
    // to fix. Assert each specifically rather than with a loose text match.
    await expect(page.locator("#amount-error")).toContainText(
      /more than the 1300.00 outstanding/,
    );
    // Filtered rather than scoped: the alert sits above both forms, and Next
    // renders its own role="alert" route announcer alongside it.
    await expect(
      page.getByRole("alert").filter({ hasText: /change is not a payment/ }),
    ).toBeVisible();
  });

  test("requires a reference for money that lands elsewhere", async ({
    page,
  }) => {
    await signIn(page);
    await sellWithDeposit(page, "500");

    await page.locator("#payment-method").selectOption("GCASH");
    await field(page, "payment-amount").fill("100");
    await page.getByRole("button", { name: "Record payment" }).click();

    await expect(page.getByText(/needs its reference number/)).toBeVisible();
  });

  test("refunds without touching the payment it answers to", async ({
    page,
  }) => {
    await signIn(page);
    await sellInFull(page);

    // Exact, because the status controls also offer "Move to refunded".
    await page.getByRole("button", { name: "Refund", exact: true }).click();
    await expect(field(page, "refund-amount")).toHaveValue("1800.00");
    await field(page, "refund-reason").fill("Job cancelled after payment");
    await page.getByRole("button", { name: "Issue refund" }).click();

    await expect(page.getByText(/Refund RF-\d{6} recorded/)).toBeVisible();

    await page.reload();

    // The payment stands, the refund is its own line, and the order is closed.
    await expect(page.getByText("Refunded").first()).toBeVisible();
    await expect(page.getByText("₱1,800.00").first()).toBeVisible();
    await expect(page.getByText("-₱1,800.00").first()).toBeVisible();
  });

  test("allows a partial refund and leaves the order where it is", async ({
    page,
  }) => {
    await signIn(page);
    await sellInFull(page);

    // Exact, because the status controls also offer "Move to refunded".
    await page.getByRole("button", { name: "Refund", exact: true }).click();
    await field(page, "refund-amount").fill("300");
    await field(page, "refund-reason").fill("One item was wrong");
    await page.getByRole("button", { name: "Issue refund" }).click();

    await expect(page.getByText(/Refund RF-\d{6} recorded/)).toBeVisible();

    await page.reload();

    // Some of the work was still paid for, so the order stays PAID.
    await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("-₱300.00").first()).toBeVisible();
    // And the ₱300 is owed again — a refund puts money back on the customer's
    // side of the ledger.
    await expect(page.getByText("₱300.00").first()).toBeVisible();
  });

  test("refuses to give back more than was received", async ({ page }) => {
    await signIn(page);
    await sellWithDeposit(page, "500");

    // Exact, because the status controls also offer "Move to refunded".
    await page.getByRole("button", { name: "Refund", exact: true }).click();
    await field(page, "refund-amount").fill("600");
    await field(page, "refund-reason").fill("Too much");
    await page.getByRole("button", { name: "Issue refund" }).click();

    await expect(
      page.getByText(/Only 500.00 has been received against this sale/),
    ).toBeVisible();
  });

  test("records an expense and totals it by category", async ({ page }) => {
    await signIn(page);
    await page.goto("/finance/expenses/new");

    await page.locator("#category").selectOption("ELECTRICITY");
    await field(page, "payee").fill(EXPENSE_PAYEE);
    await field(page, "amount").fill("4250.75");
    await page.getByRole("button", { name: "Record expense" }).click();

    await expect(page).toHaveURL(/\/finance\/expenses\?q=EXP-/);
    await expect(page.getByRole("cell", { name: EXPENSE_PAYEE })).toBeVisible();
    await expect(page.getByText("₱4,250.75").first()).toBeVisible();
    await expect(page.getByText(/^EXP-\d{6}$/)).toBeVisible();
  });

  test("edits an expense rather than deleting it", async ({ page }) => {
    await signIn(page);
    await page.goto(`/finance/expenses?q=${encodeURIComponent(EXPENSE_PAYEE)}`);

    await page.getByRole("link", { name: /^Edit EXP-/ }).click();
    await expect(
      page.getByRole("heading", { name: "Edit expense" }),
    ).toBeVisible();

    await field(page, "amount").fill("4500.00");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page).toHaveURL(/\/finance\/expenses$/);
    await expect(page.getByText("₱4,500.00").first()).toBeVisible();
  });

  test("rejects an expense with no payee", async ({ page }) => {
    await signIn(page);
    await page.goto("/finance/expenses/new");

    await field(page, "amount").fill("100");
    await page.getByRole("button", { name: "Record expense" }).click();

    await expect(page.locator("#payee-error")).toContainText("Who was paid?");
  });

  test("shows what is still owed", async ({ page }) => {
    await signIn(page);
    await sellWithDeposit(page, "500");

    await page.goto("/finance/payments");

    await expect(page.getByText("Still owed").first()).toBeVisible();
    await expect(
      page.getByRole("cell", { name: CUSTOMER_NAME }).first(),
    ).toBeVisible();
    await expect(page.getByText("₱1,300.00").first()).toBeVisible();
  });
});
