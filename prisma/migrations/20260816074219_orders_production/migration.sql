-- CreateEnum
CREATE TYPE "OrderSource" AS ENUM ('POS', 'WALK_IN', 'WEBSITE', 'SHOPEE', 'TIKTOK_SHOP', 'MANUAL');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('QUOTE', 'PENDING_PAYMENT', 'DEPOSIT_PAID', 'PAID', 'FOR_DESIGN', 'DESIGN_APPROVED', 'FOR_PRINTING', 'PRINTING', 'QUALITY_CHECK', 'READY_FOR_PICKUP', 'COMPLETED', 'ON_HOLD', 'CANCELLED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "OrderPriority" AS ENUM ('NORMAL', 'RUSH');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENTAGE', 'AMOUNT');

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL,
    "order_number" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "source" "OrderSource" NOT NULL DEFAULT 'MANUAL',
    "status" "OrderStatus" NOT NULL DEFAULT 'QUOTE',
    "subtotal" DECIMAL(14,2) NOT NULL,
    "discount_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "priority" "OrderPriority" NOT NULL DEFAULT 'NORMAL',
    "due_date" DATE,
    "assigned_to_id" TEXT,
    "notes" TEXT,
    "placed_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "cancelled_reason" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "product_id" TEXT,
    "sku" TEXT,
    "product_name" TEXT NOT NULL,
    "description" TEXT,
    "pricing_type" "PricingType" NOT NULL,
    "dimension_unit" TEXT,
    "price_unit" TEXT,
    "width" DECIMAL(14,4),
    "height" DECIMAL(14,4),
    "length" DECIMAL(14,4),
    "pages" DECIMAL(14,4),
    "hours" DECIMAL(14,4),
    "custom_units" DECIMAL(14,4),
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit_price" DECIMAL(12,4) NOT NULL,
    "billable_units" DECIMAL(14,4) NOT NULL,
    "billable_unit_label" TEXT NOT NULL,
    "unit_subtotal" DECIMAL(14,2) NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "discount_type" "DiscountType",
    "discount_value" DECIMAL(14,4),
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "net_amount" DECIMAL(14,2) NOT NULL,
    "tax_category" "TaxCategory" NOT NULL,
    "tax_rate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "tax_inclusive" BOOLEAN NOT NULL DEFAULT false,
    "tax_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxable_base" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "derivation" JSONB,
    "notes" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_status_history" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "from_status" "OrderStatus",
    "to_status" "OrderStatus" NOT NULL,
    "reason" TEXT,
    "changed_by_id" TEXT,
    "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "orders_order_number_key" ON "orders"("order_number");

-- CreateIndex
CREATE INDEX "orders_customer_id_idx" ON "orders"("customer_id");

-- CreateIndex
CREATE INDEX "orders_status_idx" ON "orders"("status");

-- CreateIndex
CREATE INDEX "orders_source_idx" ON "orders"("source");

-- CreateIndex
CREATE INDEX "orders_due_date_idx" ON "orders"("due_date");

-- CreateIndex
CREATE INDEX "orders_created_at_idx" ON "orders"("created_at");

-- CreateIndex
CREATE INDEX "orders_assigned_to_id_idx" ON "orders"("assigned_to_id");

-- CreateIndex
CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");

-- CreateIndex
CREATE INDEX "order_items_product_id_idx" ON "order_items"("product_id");

-- CreateIndex
CREATE INDEX "order_status_history_order_id_changed_at_idx" ON "order_status_history"("order_id", "changed_at");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written CHECK constraints.
--
-- The same rules live in the pricing engine and the order service; these are
-- the backstop for anything that writes to these tables without going through
-- them. An order whose printed lines do not add up is worse than no order.
-- ---------------------------------------------------------------------------

-- Money on an order is never negative, and the total is what the parts add to.
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_amounts_check"
  CHECK ("subtotal" >= 0 AND "discount_total" >= 0 AND "tax_total" >= 0 AND "total" >= 0);

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_total_check"
  CHECK ("total" = "subtotal" - "discount_total" + "tax_total");

-- A cancelled order records when and why; a completed one records when.
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_cancelled_check"
  CHECK (
    "status" <> 'CANCELLED'
    OR ("cancelled_at" IS NOT NULL
        AND COALESCE(NULLIF(btrim("cancelled_reason"), ''), '') <> '')
  );

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_completed_check"
  CHECK ("status" <> 'COMPLETED' OR "completed_at" IS NOT NULL);

-- Selling zero of something is not a sale, and a negative quantity would turn
-- a line into a credit without any of the controls a refund has.
ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_quantity_check"
  CHECK ("quantity" > 0);

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_price_check"
  CHECK ("unit_price" >= 0 AND "unit_subtotal" >= 0 AND "subtotal" >= 0);

-- A discount cannot exceed the line it discounts. The engine rejects this
-- outright rather than clamping; this stops it being written around.
ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_discount_check"
  CHECK ("discount_amount" >= 0 AND "discount_amount" <= "subtotal");

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_net_check"
  CHECK ("net_amount" = "subtotal" - "discount_amount");

-- Exclusive tax adds to the net; inclusive tax is already inside it. Either way
-- the line total must be the net plus whatever tax was added on top.
ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_total_check"
  CHECK (
    ("tax_inclusive" AND "total" = "net_amount")
    OR (NOT "tax_inclusive" AND "total" = "net_amount" + "tax_amount")
  );

-- A non-taxable line cannot carry tax. Under the shop's non-VAT registration
-- every line is non-taxable, so this is the constraint that would catch a
-- percentage-tax amount leaking onto a customer's line.
ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_tax_category_check"
  CHECK ("tax_category" = 'TAXABLE' OR ("tax_amount" = 0 AND "tax_rate" = 0));

-- A status change that goes nowhere is not a status change.
ALTER TABLE "order_status_history"
  ADD CONSTRAINT "order_status_history_change_check"
  CHECK ("from_status" IS NULL OR "from_status" <> "to_status");
