-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('RENT', 'ELECTRICITY', 'INTERNET', 'SALARIES', 'MATERIALS', 'INK', 'EQUIPMENT', 'MAINTENANCE', 'TRANSPORTATION', 'DELIVERY', 'ADVERTISING', 'SOFTWARE', 'BANK_FEES', 'MARKETPLACE_FEES', 'OTHER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentType" ADD VALUE 'REFUND';
ALTER TYPE "DocumentType" ADD VALUE 'EXPENSE';

-- CreateTable
CREATE TABLE "refunds" (
    "id" TEXT NOT NULL,
    "refund_number" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "sales_document_id" TEXT NOT NULL,
    "payment_id" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference_number" TEXT,
    "reason" TEXT NOT NULL,
    "processed_by_id" TEXT,
    "processed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" TEXT NOT NULL,
    "expense_number" TEXT NOT NULL,
    "category" "ExpenseCategory" NOT NULL,
    "expense_date" DATE NOT NULL,
    "payee" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference_number" TEXT,
    "description" TEXT,
    "supplier_id" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "refunds_refund_number_key" ON "refunds"("refund_number");

-- CreateIndex
CREATE INDEX "refunds_order_id_idx" ON "refunds"("order_id");

-- CreateIndex
CREATE INDEX "refunds_sales_document_id_idx" ON "refunds"("sales_document_id");

-- CreateIndex
CREATE INDEX "refunds_processed_at_idx" ON "refunds"("processed_at");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_expense_number_key" ON "expenses"("expense_number");

-- CreateIndex
CREATE INDEX "expenses_category_idx" ON "expenses"("category");

-- CreateIndex
CREATE INDEX "expenses_expense_date_idx" ON "expenses"("expense_date");

-- CreateIndex
CREATE INDEX "expenses_supplier_id_idx" ON "expenses"("supplier_id");

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_sales_document_id_fkey" FOREIGN KEY ("sales_document_id") REFERENCES "sales_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_processed_by_id_fkey" FOREIGN KEY ("processed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written CHECK constraints.
--
-- Money that has already moved, so these are the strictest in the schema. The
-- same rules live in the finance services; these catch anything that writes to
-- these tables without going through them.
-- ---------------------------------------------------------------------------

-- A zero refund is not a refund, and a negative one is a payment wearing a
-- disguise — payments have their own controls.
ALTER TABLE "refunds"
  ADD CONSTRAINT "refunds_amount_check"
  CHECK ("amount" > 0);

-- A refund with no stated reason is indistinguishable from money going missing.
ALTER TABLE "refunds"
  ADD CONSTRAINT "refunds_reason_check"
  CHECK (COALESCE(NULLIF(btrim("reason"), ''), '') <> '');

-- Likewise for an expense: zero costs nothing, and a negative expense is income
-- recorded in the wrong place.
ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_amount_check"
  CHECK ("amount" > 0);

-- An expense paid to nobody cannot be substantiated.
ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_payee_check"
  CHECK (COALESCE(NULLIF(btrim("payee"), ''), '') <> '');
