-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'GCASH', 'MAYA', 'BANK_TRANSFER', 'CARD', 'SHOPEE', 'TIKTOK_SHOP', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('COMPLETED', 'VOIDED');

-- CreateTable
CREATE TABLE "sales_documents" (
    "id" TEXT NOT NULL,
    "document_number" TEXT NOT NULL,
    "document_type" "SalesDocumentType" NOT NULL,
    "order_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "discount_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "notice" TEXT,
    "voided_at" TIMESTAMP(3),
    "voided_reason" TEXT,
    "voided_by_id" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "sales_document_id" TEXT,
    "method" "PaymentMethod" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reference_number" TEXT,
    "status" "PaymentStatus" NOT NULL DEFAULT 'COMPLETED',
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "voided_at" TIMESTAMP(3),
    "voided_reason" TEXT,
    "received_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sales_documents_document_number_key" ON "sales_documents"("document_number");

-- CreateIndex
CREATE UNIQUE INDEX "sales_documents_order_id_key" ON "sales_documents"("order_id");

-- CreateIndex
CREATE INDEX "sales_documents_customer_id_idx" ON "sales_documents"("customer_id");

-- CreateIndex
CREATE INDEX "sales_documents_document_type_idx" ON "sales_documents"("document_type");

-- CreateIndex
CREATE INDEX "sales_documents_issued_at_idx" ON "sales_documents"("issued_at");

-- CreateIndex
CREATE INDEX "payments_order_id_idx" ON "payments"("order_id");

-- CreateIndex
CREATE INDEX "payments_sales_document_id_idx" ON "payments"("sales_document_id");

-- CreateIndex
CREATE INDEX "payments_method_idx" ON "payments"("method");

-- CreateIndex
CREATE INDEX "payments_received_at_idx" ON "payments"("received_at");

-- CreateIndex
CREATE INDEX "payments_status_idx" ON "payments"("status");

-- AddForeignKey
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_voided_by_id_fkey" FOREIGN KEY ("voided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_documents" ADD CONSTRAINT "sales_documents_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_sales_document_id_fkey" FOREIGN KEY ("sales_document_id") REFERENCES "sales_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written CHECK constraints.
--
-- These guard money that has changed hands, so they are the strictest set in
-- the schema. The same rules live in the checkout service; these catch anything
-- that writes to these tables without going through it.
-- ---------------------------------------------------------------------------

-- A document's money is never negative, and its printed total is what its parts
-- add up to — the same rule the order it was issued from obeys.
ALTER TABLE "sales_documents"
  ADD CONSTRAINT "sales_documents_amounts_check"
  CHECK ("subtotal" >= 0 AND "discount_total" >= 0 AND "tax_total" >= 0 AND "total" >= 0);

ALTER TABLE "sales_documents"
  ADD CONSTRAINT "sales_documents_total_check"
  CHECK ("total" = "subtotal" - "discount_total" + "tax_total");

-- A voided document records when and why. Voiding is the only way a finalized
-- document changes, so a void with no explanation is not a void.
ALTER TABLE "sales_documents"
  ADD CONSTRAINT "sales_documents_void_check"
  CHECK (
    ("voided_at" IS NULL AND "voided_reason" IS NULL)
    OR ("voided_at" IS NOT NULL
        AND COALESCE(NULLIF(btrim("voided_reason"), ''), '') <> '')
  );

-- A zero payment is not a payment, and a negative one is a refund wearing a
-- disguise — refunds are their own records with their own controls.
ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_check"
  CHECK ("amount" > 0);

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_void_check"
  CHECK (
    ("status" = 'COMPLETED' AND "voided_at" IS NULL)
    OR ("status" = 'VOIDED'
        AND "voided_at" IS NOT NULL
        AND COALESCE(NULLIF(btrim("voided_reason"), ''), '') <> '')
  );
