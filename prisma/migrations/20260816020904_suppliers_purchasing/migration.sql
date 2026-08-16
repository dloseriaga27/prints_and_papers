-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "DocumentType" ADD VALUE 'SUPPLIER';

-- CreateTable
CREATE TABLE "suppliers" (
    "id" TEXT NOT NULL,
    "supplier_code" TEXT NOT NULL,
    "company_name" TEXT NOT NULL,
    "contact_person" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "address_line1" TEXT,
    "address_line2" TEXT,
    "barangay" TEXT,
    "city" TEXT,
    "province" TEXT,
    "postal_code" TEXT,
    "tin" TEXT,
    "branch_code" TEXT,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" TEXT NOT NULL,
    "po_number" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "order_date" DATE NOT NULL,
    "expected_date" DATE,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "tax_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "notes" TEXT,
    "ordered_at" TIMESTAMP(3),
    "received_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "cancelled_reason" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" TEXT NOT NULL,
    "purchase_order_id" TEXT NOT NULL,
    "material_id" TEXT NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit_cost" DECIMAL(12,4) NOT NULL,
    "received_quantity" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_supplier_code_key" ON "suppliers"("supplier_code");

-- CreateIndex
CREATE INDEX "suppliers_is_active_idx" ON "suppliers"("is_active");

-- CreateIndex
CREATE INDEX "suppliers_company_name_idx" ON "suppliers"("company_name");

-- CreateIndex
CREATE INDEX "suppliers_email_idx" ON "suppliers"("email");

-- CreateIndex
CREATE INDEX "suppliers_phone_idx" ON "suppliers"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_po_number_key" ON "purchase_orders"("po_number");

-- CreateIndex
CREATE INDEX "purchase_orders_supplier_id_idx" ON "purchase_orders"("supplier_id");

-- CreateIndex
CREATE INDEX "purchase_orders_status_idx" ON "purchase_orders"("status");

-- CreateIndex
CREATE INDEX "purchase_orders_order_date_idx" ON "purchase_orders"("order_date");

-- CreateIndex
CREATE INDEX "purchase_order_items_material_id_idx" ON "purchase_order_items"("material_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_purchase_order_id_material_id_key" ON "purchase_order_items"("purchase_order_id", "material_id");

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written CHECK constraints.
--
-- Prisma does not manage CHECK constraints and leaves them alone, so these
-- survive future migrations. They are the last line of defence: the same rules
-- live in the validation schemas and the purchasing service, but a write that
-- bypasses both must still not be able to store a purchase order that is
-- internally inconsistent.
-- ---------------------------------------------------------------------------

-- A supplier with a blank name or code cannot be picked from a list or printed
-- on a purchase order.
ALTER TABLE "suppliers"
  ADD CONSTRAINT "suppliers_code_present_check"
  CHECK (btrim("supplier_code") <> '');

ALTER TABLE "suppliers"
  ADD CONSTRAINT "suppliers_name_present_check"
  CHECK (btrim("company_name") <> '');

-- Money is never negative on a purchase order, and the printed total must equal
-- what the lines and tax add up to.
ALTER TABLE "purchase_orders"
  ADD CONSTRAINT "purchase_orders_amounts_check"
  CHECK ("subtotal" >= 0 AND "tax_total" >= 0 AND "total" >= 0);

ALTER TABLE "purchase_orders"
  ADD CONSTRAINT "purchase_orders_total_check"
  CHECK ("total" = "subtotal" + "tax_total");

-- Expecting delivery before the order was placed is a data-entry error.
ALTER TABLE "purchase_orders"
  ADD CONSTRAINT "purchase_orders_dates_check"
  CHECK ("expected_date" IS NULL OR "expected_date" >= "order_date");

-- A cancelled order records when; a received one records when.
ALTER TABLE "purchase_orders"
  ADD CONSTRAINT "purchase_orders_cancelled_check"
  CHECK ("status" <> 'CANCELLED' OR "cancelled_at" IS NOT NULL);

ALTER TABLE "purchase_orders"
  ADD CONSTRAINT "purchase_orders_received_check"
  CHECK ("status" <> 'RECEIVED' OR "received_at" IS NOT NULL);

-- Ordering zero of something is not an order, and a negative quantity would
-- invert the receipt into a stock deduction.
ALTER TABLE "purchase_order_items"
  ADD CONSTRAINT "purchase_order_items_quantity_check"
  CHECK ("quantity" > 0);

ALTER TABLE "purchase_order_items"
  ADD CONSTRAINT "purchase_order_items_cost_check"
  CHECK ("unit_cost" >= 0);

-- Over-receipt is the failure mode that quietly inflates stock: more arrives
-- than was ordered, nobody notices, and the ledger disagrees with the delivery
-- note. Refuse it at the table.
ALTER TABLE "purchase_order_items"
  ADD CONSTRAINT "purchase_order_items_received_check"
  CHECK ("received_quantity" >= 0 AND "received_quantity" <= "quantity");

ALTER TABLE "purchase_order_items"
  ADD CONSTRAINT "purchase_order_items_line_total_check"
  CHECK ("line_total" >= 0);
