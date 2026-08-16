import "dotenv/config";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

/**
 * Phase 9 acceptance: the point of sale.
 *
 * This is the end-to-end flow CLAUDE.md names: login → POS → customer →
 * product → dimensions → payment → document. The assertion that matters is
 * that the total is the *server's*, computed from the catalogue, and that the
 * money recorded is only what was applied to the sale.
 *
 * Requires the database to be running, migrated and seeded:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 */

const ADMIN_EMAIL =
  process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";

const CUSTOMER_NAME = "E2E POS Customer";
const CUSTOMER_CODE = "C-E2E8";
const CUSTOMER_OPTION = `${CUSTOMER_NAME} (${CUSTOMER_CODE})`;
const PRODUCT_SKU = "E2E-POS-TARP";
const PRODUCT_NAME = "E2E POS Tarpaulin";
/** Buyer name the walk-in test writes onto its document; used to clean it up. */
const WALK_IN_BUYER = "Ana Reyes";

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

/** Tears down in dependency order. Documents and payments block order deletes. */
async function removeTestData(): Promise<void> {
  await withDb(async (client) => {
    await client.query(
      `DELETE FROM audit_logs
        WHERE entity_type IN ('Order', 'SalesDocument')
          AND entity_id IN (
            SELECT o.id FROM orders o
              JOIN customers c ON c.id = o.customer_id
             WHERE c.company_name = $1
            UNION ALL
            SELECT d.id FROM sales_documents d
              JOIN customers c ON c.id = d.customer_id
             WHERE c.company_name = $1
          )`,
      [CUSTOMER_NAME],
    );
    await client.query(
      `DELETE FROM payments
        WHERE order_id IN (
          SELECT o.id FROM orders o
            JOIN customers c ON c.id = o.customer_id
           WHERE c.company_name = $1
        )`,
      [CUSTOMER_NAME],
    );
    // The walk-in test books against the *shared* walk-in customer, which must
    // survive. Its order is found through the buyer name its document carries,
    // and the ids are read before the documents go — deleting them first would
    // lose the only link back to the order.
    const walkIn = await client.query<{ order_id: string }>(
      "SELECT order_id FROM sales_documents WHERE buyer_name = $1",
      [WALK_IN_BUYER],
    );
    const walkInOrderIds = walkIn.rows.map((row) => row.order_id);

    if (walkInOrderIds.length > 0) {
      await client.query("DELETE FROM payments WHERE order_id = ANY($1)", [
        walkInOrderIds,
      ]);
    }

    await client.query("DELETE FROM sales_documents WHERE buyer_name = $1", [
      WALK_IN_BUYER,
    ]);
    await client.query(
      `DELETE FROM sales_documents
        WHERE customer_id IN (SELECT id FROM customers WHERE company_name = $1)`,
      [CUSTOMER_NAME],
    );

    if (walkInOrderIds.length > 0) {
      await client.query("DELETE FROM orders WHERE id = ANY($1)", [
        walkInOrderIds,
      ]);
    }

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

/** Rings up a 3ft × 4ft tarpaulin against the test customer. */
async function ringUp(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/pos");
  await page.locator("#pos-customer").selectOption({ label: CUSTOMER_OPTION });
  await field(page, "pos-search").fill(PRODUCT_SKU);
  await page.getByRole("button", { name: new RegExp(PRODUCT_NAME) }).click();
  await field(page, "cart-0-width").fill("3");
  await field(page, "cart-0-height").fill("4");
}

test.describe("point of sale", () => {
  test.beforeAll(async () => {
    await removeTestData();
    await createFixtures();
  });

  test.afterAll(async () => {
    await removeTestData();
  });

  test("requires authentication", async ({ page }) => {
    await page.goto("/pos");

    await expect(page).toHaveURL(/\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Fpos/);
  });

  test("completes a sale end to end", async ({ page }) => {
    await signIn(page);
    await ringUp(page);

    // 3 ft × 4 ft = 12 sq.ft. at ₱150 = ₱1,800.
    await expect(page.getByTestId("pos-total")).toHaveText("₱1,800.00");

    await page.getByRole("button", { name: "Exact amount" }).click();
    await page.getByRole("button", { name: "Complete sale" }).click();

    await expect(page.getByText(/Paid in full/)).toBeVisible();
    // The document is issued from the acknowledgement-receipt series.
    await expect(page.getByText(/^AR-\d{6}$/)).toBeVisible();
    await expect(page.getByText("₱1,800.00")).toBeVisible();
  });

  test("issues a document that says what it is", async ({ page }) => {
    await signIn(page);
    await ringUp(page);
    await page.getByRole("button", { name: "Exact amount" }).click();
    await page.getByRole("button", { name: "Complete sale" }).click();
    await page.getByRole("link", { name: "Open receipt" }).click();

    await expect(page).toHaveURL(/\/pos\/receipt\/[0-9a-f-]{36}$/);

    // Scoped to the document itself — the page chrome mentions the same words.
    const receipt = page.getByRole("article");

    await expect(receipt.getByText("Acknowledgement Receipt")).toBeVisible();
    // The RR 7-2024 notice, copied onto the document when it was issued.
    await expect(
      receipt.getByText("THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX"),
    ).toBeVisible();
    await expect(
      receipt.getByText(
        "This is a supplementary document. It is not a BIR sales invoice.",
      ),
    ).toBeVisible();
    await expect(receipt.getByText(CUSTOMER_NAME)).toBeVisible();
    await expect(receipt.getByText("12 sq.ft. @ ₱150.00")).toBeVisible();
  });

  test("records a deposit as a deposit, not a paid order", async ({ page }) => {
    await signIn(page);
    await ringUp(page);

    await field(page, "tender-0-amount").fill("500");
    await page.getByRole("button", { name: "Complete sale" }).click();

    await expect(page.getByText(/Deposit taken/)).toBeVisible();
    await expect(page.getByText("₱1,300.00")).toBeVisible();

    await page.getByRole("link", { name: "View order" }).click();
    // The shop floor sees a deposit, not a paid job.
    await expect(page.getByText("Deposit paid").first()).toBeVisible();
  });

  test("refuses to record more money than the sale is worth", async ({
    page,
  }) => {
    await signIn(page);
    await ringUp(page);

    // A transfer cannot produce change, so ₱2,000 against an ₱1,800 sale is a
    // mistype. Recording it would book revenue the shop never earned.
    await page.locator("#tender-0-method").selectOption("GCASH");
    await field(page, "tender-0-amount").fill("2000");
    await field(page, "tender-0-reference").fill("GC-E2E-OVER");
    await page.getByRole("button", { name: "Complete sale" }).click();

    await expect(page.getByText(/more than the 1800.00 due/)).toBeVisible();
    await expect(page.getByText(/change is not a payment/)).toBeVisible();
  });

  test("filters the products by category", async ({ page }) => {
    await signIn(page);
    await page.goto("/pos");

    const categories = page.getByRole("group", { name: "Product categories" });

    await expect(categories).toBeVisible();

    // The fixture product is uncategorised, so it lives in that bucket and
    // nowhere else.
    await categories.getByRole("button", { name: /^Uncategorised/ }).click();
    await expect(
      page.getByRole("button", { name: new RegExp(PRODUCT_NAME) }),
    ).toBeVisible();

    await categories.getByRole("button", { name: /^Large Format/ }).click();
    await expect(
      page.getByRole("button", { name: new RegExp(PRODUCT_NAME) }),
    ).toHaveCount(0);

    // Back to everything.
    await categories.getByRole("button", { name: /^All/ }).click();
    await expect(
      page.getByRole("button", { name: new RegExp(PRODUCT_NAME) }),
    ).toBeVisible();
  });

  test("a search crosses categories", async ({ page }) => {
    await signIn(page);
    await page.goto("/pos");

    const categories = page.getByRole("group", { name: "Product categories" });

    // Sitting in a category the product is not in...
    await categories.getByRole("button", { name: /^Large Format/ }).click();
    await expect(
      page.getByRole("button", { name: new RegExp(PRODUCT_NAME) }),
    ).toHaveCount(0);

    // ...typing a SKU still finds it. Someone who knows what they want should
    // not have to guess its category first.
    await field(page, "pos-search").fill(PRODUCT_SKU);
    await expect(
      page.getByRole("button", { name: new RegExp(PRODUCT_NAME) }),
    ).toBeVisible();
  });

  test("breaks the sale down into subtotal, discount, tax and total", async ({
    page,
  }) => {
    await signIn(page);
    await ringUp(page);

    // 12 sq.ft. at ₱150, nothing off, and no tax on the line: the shop is
    // non-VAT, so the percentage tax is the seller's and never appears here.
    await expect(page.getByTestId("pos-subtotal")).toHaveText("₱1,800.00");
    await expect(page.getByTestId("pos-discount")).toHaveText("₱0.00");
    await expect(page.getByTestId("pos-tax")).toHaveText("₱0.00");
    await expect(page.getByTestId("pos-total")).toHaveText("₱1,800.00");
  });

  test("takes a discount off the line and off the total", async ({ page }) => {
    await signIn(page);
    await ringUp(page);

    await page.locator("#cart-0-discountType").selectOption("PERCENTAGE");
    await field(page, "cart-0-discountValue").fill("10");

    await expect(page.getByTestId("pos-subtotal")).toHaveText("₱1,800.00");
    await expect(page.getByTestId("pos-discount")).toHaveText("-₱180.00");
    await expect(page.getByTestId("pos-total")).toHaveText("₱1,620.00");

    // And the server agrees — it re-prices the discount from the catalogue.
    await page.getByRole("button", { name: "Exact amount" }).click();
    await page.getByRole("button", { name: "Complete sale" }).click();
    await expect(page.getByText(/Paid in full/)).toBeVisible();
    await expect(page.getByText("₱1,620.00")).toBeVisible();
  });

  test("takes a peso discount as well as a percentage", async ({ page }) => {
    await signIn(page);
    await ringUp(page);

    await page.locator("#cart-0-discountType").selectOption("AMOUNT");
    await field(page, "cart-0-discountValue").fill("300");

    await expect(page.getByTestId("pos-discount")).toHaveText("-₱300.00");
    await expect(page.getByTestId("pos-total")).toHaveText("₱1,500.00");
  });

  test("works out change from the cash received", async ({ page }) => {
    await signIn(page);
    await ringUp(page);

    // Change reads zero before anything is handed over, rather than being
    // absent — a blank where a figure belongs reads as a missing figure.
    await expect(page.getByTestId("pos-change")).toHaveText("₱0.00");

    // One field: key what the customer handed over and the rest follows.
    await field(page, "tender-0-amount").fill("2000");

    await expect(page.getByTestId("pos-applied")).toHaveText("₱1,800.00");
    await expect(page.getByTestId("pos-balance")).toHaveText("₱0.00");
    await expect(page.getByTestId("pos-change")).toHaveText("₱200.00");
    await expect(page.getByText("₱1,800.00 applied, ₱200.00 change")).toBeVisible();
  });

  test("records only what the cash settled, not the note handed over", async ({
    page,
  }) => {
    await signIn(page);
    await ringUp(page);

    await field(page, "tender-0-amount").fill("2000");
    await page.getByRole("button", { name: "Complete sale" }).click();

    // ₱1,800 recorded, not ₱2,000 — change never reaches the server.
    await expect(page.getByText(/Paid in full/)).toBeVisible();
    await page.getByRole("link", { name: "Open receipt" }).click();

    const receipt = page.getByRole("article");

    await expect(receipt.getByText("₱1,800.00").first()).toBeVisible();
    await expect(receipt.getByText("₱2,000.00")).toHaveCount(0);
  });

  test("edits a line's quantity and discount from the cart", async ({
    page,
  }) => {
    await signIn(page);
    await ringUp(page);

    // An area-priced line opens itself, because it cannot be priced without
    // its measurements. Closing it leaves the compact row.
    await page
      .getByRole("button", { name: `Done editing ${PRODUCT_NAME}` })
      .click();
    await expect(page.locator("#cart-0-quantity")).toHaveCount(0);

    // The row still says what it is: measurements and amount.
    await expect(page.getByRole("cell", { name: /3ft × 4ft/ })).toBeVisible();

    await page.getByRole("button", { name: `Edit ${PRODUCT_NAME}` }).click();
    await field(page, "cart-0-quantity").fill("2");
    await page.locator("#cart-0-discountType").selectOption("PERCENTAGE");
    await field(page, "cart-0-discountValue").fill("10");

    // 2 × ₱1,800 = ₱3,600, less 10%.
    await expect(page.getByTestId("pos-subtotal")).toHaveText("₱3,600.00");
    await expect(page.getByTestId("pos-discount")).toHaveText("-₱360.00");
    await expect(page.getByTestId("pos-total")).toHaveText("₱3,240.00");
  });

  test("says when a line still needs its measurements", async ({ page }) => {
    await signIn(page);
    await page.goto("/pos");
    await page.locator("#pos-customer").selectOption({ label: CUSTOMER_OPTION });
    await field(page, "pos-search").fill(PRODUCT_SKU);
    await page.getByRole("button", { name: new RegExp(PRODUCT_NAME) }).click();

    // Added without dimensions: the row says so rather than quietly pricing
    // itself at zero.
    await expect(page.getByText("Needs width and height")).toBeVisible();
    await expect(page.getByTestId("pos-total")).toHaveText("₱0.00");
  });

  test("requires a reference for money that lands elsewhere", async ({
    page,
  }) => {
    await signIn(page);
    await ringUp(page);

    await page.locator("#tender-0-method").selectOption("GCASH");
    await field(page, "tender-0-amount").fill("1800");
    await page.getByRole("button", { name: "Complete sale" }).click();

    await expect(
      page.getByText(/needs its reference number/),
    ).toBeVisible();
  });

  test("splits a payment across two methods", async ({ page }) => {
    await signIn(page);
    await ringUp(page);

    await field(page, "tender-0-amount").fill("800");
    await page.getByRole("button", { name: "Split payment" }).click();
    await page.locator("#tender-1-method").selectOption("GCASH");
    await field(page, "tender-1-amount").fill("1000");
    await field(page, "tender-1-reference").fill("GC-E2E-0001");
    await page.getByRole("button", { name: "Complete sale" }).click();

    await expect(page.getByText(/Paid in full/)).toBeVisible();

    await page.getByRole("link", { name: "Open receipt" }).click();

    const receipt = page.getByRole("article");

    await expect(receipt.getByText("Cash").first()).toBeVisible();
    await expect(receipt.getByText(/GCash · GC-E2E-0001/)).toBeVisible();
  });

  test("voids a document without deleting it", async ({ page }) => {
    await signIn(page);
    await ringUp(page);
    await page.getByRole("button", { name: "Exact amount" }).click();
    await page.getByRole("button", { name: "Complete sale" }).click();
    await page.getByRole("link", { name: "Open receipt" }).click();

    await page.getByRole("button", { name: "Void" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Reason").fill("Rung up against the wrong customer");
    await dialog.getByRole("button", { name: "Void document" }).click();

    // The dialog closes only once the void has landed. Reloading before then
    // aborts the in-flight action.
    await expect(dialog).toBeHidden();

    await page.reload();
    // The number stays; the document says it is void.
    await expect(page.getByText(/Voided — Rung up against the wrong customer/)).toBeVisible();
    await expect(page.getByText(/^AR-\d{6}$/)).toBeVisible();
  });

  test("puts optional walk-in details on the document", async ({ page }) => {
    await signIn(page);
    await page.goto("/pos");

    // The walk-in record is the default, so the details panel is offered.
    await page.getByText("Walk-in details (optional)").click();
    await field(page, "buyer-name").fill(WALK_IN_BUYER);
    await field(page, "buyer-phone").fill("0917 555 1234");
    await field(page, "buyer-address").fill("Purok 3, Daraga");

    await field(page, "pos-search").fill(PRODUCT_SKU);
    await page.getByRole("button", { name: new RegExp(PRODUCT_NAME) }).click();
    await field(page, "cart-0-width").fill("3");
    await field(page, "cart-0-height").fill("4");
    await page.getByRole("button", { name: "Exact amount" }).click();
    await page.getByRole("button", { name: "Complete sale" }).click();
    await expect(page.getByText(/Paid in full/)).toBeVisible();

    await page.getByRole("link", { name: "Open receipt" }).click();

    const receipt = page.getByRole("article");

    // The name given at the counter, not the shared walk-in record.
    await expect(receipt.getByText(WALK_IN_BUYER)).toBeVisible();
    await expect(receipt.getByText("0917 555 1234")).toBeVisible();
    await expect(receipt.getByText("Purok 3, Daraga")).toBeVisible();
    await expect(receipt.getByText("Walk-in customer")).toHaveCount(0);
  });

  test("hides walk-in details when a real customer is chosen", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/pos");

    await expect(page.getByText("Walk-in details (optional)")).toBeVisible();

    // For a named customer the record is authoritative — typing a different
    // name onto the document would quietly misidentify the buyer.
    await page.locator("#pos-customer").selectOption({ label: CUSTOMER_OPTION });
    await expect(page.getByText("Walk-in details (optional)")).toHaveCount(0);
  });

  test("lists the sale and today's takings", async ({ page }) => {
    await signIn(page);
    await ringUp(page);
    await page.getByRole("button", { name: "Exact amount" }).click();
    await page.getByRole("button", { name: "Complete sale" }).click();
    // Wait for the sale to land before navigating — leaving the page mid-action
    // aborts it, and then there is nothing to list.
    await expect(page.getByText(/Paid in full/)).toBeVisible();

    await page.goto("/pos/sales?today=1");

    await expect(page.getByText("Taken today")).toBeVisible();
    await expect(
      page.getByRole("cell", { name: CUSTOMER_NAME }).first(),
    ).toBeVisible();
    await expect(page.getByText(/^Cash ₱/)).toBeVisible();
  });
});
