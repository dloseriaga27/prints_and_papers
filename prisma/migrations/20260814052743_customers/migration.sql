-- CreateEnum
CREATE TYPE "CustomerType" AS ENUM ('INDIVIDUAL', 'BUSINESS', 'GOVERNMENT', 'WALK_IN', 'ONLINE', 'MARKETPLACE');

-- CreateEnum
CREATE TYPE "CustomerStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'ARCHIVED');

-- AlterEnum
ALTER TYPE "DocumentType" ADD VALUE 'CUSTOMER';

-- CreateTable
CREATE TABLE "customers" (
    "id" TEXT NOT NULL,
    "customer_code" TEXT NOT NULL,
    "type" "CustomerType" NOT NULL,
    "first_name" TEXT,
    "last_name" TEXT,
    "company_name" TEXT,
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
    "status" "CustomerStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customers_customer_code_key" ON "customers"("customer_code");

-- CreateIndex
CREATE INDEX "customers_status_idx" ON "customers"("status");

-- CreateIndex
CREATE INDEX "customers_type_idx" ON "customers"("type");

-- CreateIndex
CREATE INDEX "customers_company_name_idx" ON "customers"("company_name");

-- CreateIndex
CREATE INDEX "customers_last_name_first_name_idx" ON "customers"("last_name", "first_name");

-- CreateIndex
CREATE INDEX "customers_email_idx" ON "customers"("email");

-- CreateIndex
CREATE INDEX "customers_phone_idx" ON "customers"("phone");

-- CreateIndex
CREATE INDEX "customers_created_at_idx" ON "customers"("created_at");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- CHECK constraints (hand-written; Prisma does not model them).
-- ---------------------------------------------------------------------------

-- A customer must be identifiable by something. A row with no person name and
-- no company name cannot be put on an invoice, and would be unfindable in a
-- list. Blank strings count as absent.
ALTER TABLE "customers"
  ADD CONSTRAINT "customers_name_present_check"
  CHECK (
    COALESCE(NULLIF(BTRIM("first_name"), ''), '') <> ''
    OR COALESCE(NULLIF(BTRIM("last_name"), ''), '') <> ''
    OR COALESCE(NULLIF(BTRIM("company_name"), ''), '') <> ''
  );

-- The code is the human-readable reference used on paperwork.
ALTER TABLE "customers"
  ADD CONSTRAINT "customers_code_present_check"
  CHECK (BTRIM("customer_code") <> '');
