-- CreateEnum
CREATE TYPE "TaxRegistrationType" AS ENUM ('VAT', 'NON_VAT_PERCENTAGE', 'VAT_EXEMPT');

-- CreateEnum
CREATE TYPE "TaxpayerType" AS ENUM ('SOLE_PROPRIETORSHIP', 'PARTNERSHIP', 'CORPORATION', 'COOPERATIVE');

-- CreateEnum
CREATE TYPE "IncomeTaxRegime" AS ENUM ('GRADUATED', 'EIGHT_PERCENT_GROSS', 'CORPORATE');

-- CreateEnum
CREATE TYPE "AccountingPeriodType" AS ENUM ('CALENDAR', 'FISCAL');

-- CreateEnum
CREATE TYPE "InvoiceAuthorisation" AS ENUM ('MANUAL_ATP', 'LOOSE_LEAF', 'CAS', 'POS');

-- CreateEnum
CREATE TYPE "TaxRateKind" AS ENUM ('PERCENTAGE_TAX', 'VAT', 'WITHHOLDING_EXPANDED');

-- CreateEnum
CREATE TYPE "TaxRateBasis" AS ENUM ('GROSS_SALES', 'INVOICE_LINE');

-- CreateEnum
CREATE TYPE "TaxPeriodKind" AS ENUM ('MONTHLY', 'QUARTERLY', 'ANNUAL');

-- CreateEnum
CREATE TYPE "TaxPeriodStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'LOCKED');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('SALES_INVOICE', 'QUOTE', 'ORDER', 'PAYMENT_RECEIPT', 'PURCHASE_ORDER', 'CREDIT_NOTE');

-- CreateTable
CREATE TABLE "business_profile" (
    "id" TEXT NOT NULL,
    "singleton" BOOLEAN NOT NULL DEFAULT true,
    "registered_name" TEXT NOT NULL,
    "trade_name" TEXT,
    "tin" TEXT NOT NULL,
    "branch_code" TEXT NOT NULL DEFAULT '00000',
    "rdo_code" TEXT,
    "address_line1" TEXT NOT NULL,
    "address_line2" TEXT,
    "barangay" TEXT,
    "city" TEXT NOT NULL,
    "province" TEXT,
    "postal_code" TEXT,
    "contact_phone" TEXT,
    "contact_email" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "business_profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_configurations" (
    "id" TEXT NOT NULL,
    "registration_type" "TaxRegistrationType" NOT NULL,
    "taxpayer_type" "TaxpayerType",
    "income_tax_regime" "IncomeTaxRegime",
    "accounting_period" "AccountingPeriodType" NOT NULL DEFAULT 'CALENDAR',
    "fiscal_year_start_month" INTEGER NOT NULL DEFAULT 1,
    "invoice_authorisation" "InvoiceAuthorisation",
    "invoice_notice" TEXT,
    "invoice_threshold" DECIMAL(12,2),
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "notes" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_configurations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_rates" (
    "id" TEXT NOT NULL,
    "kind" "TaxRateKind" NOT NULL,
    "basis" "TaxRateBasis" NOT NULL,
    "rate" DECIMAL(7,4) NOT NULL,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "legal_basis" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_periods" (
    "id" TEXT NOT NULL,
    "kind" "TaxPeriodKind" NOT NULL,
    "year" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "filing_deadline" DATE,
    "status" "TaxPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "locked_at" TIMESTAMP(3),
    "locked_by_id" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_sequences" (
    "id" TEXT NOT NULL,
    "document_type" "DocumentType" NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT '',
    "padding" INTEGER NOT NULL DEFAULT 6,
    "next_number" INTEGER NOT NULL DEFAULT 1,
    "atp_number" TEXT,
    "atp_issued_at" DATE,
    "range_start" INTEGER,
    "range_end" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "description" TEXT,
    "updated_by_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "business_profile_singleton_key" ON "business_profile"("singleton");

-- CreateIndex
CREATE INDEX "tax_configurations_effective_from_effective_to_idx" ON "tax_configurations"("effective_from", "effective_to");

-- CreateIndex
CREATE UNIQUE INDEX "tax_configurations_effective_from_key" ON "tax_configurations"("effective_from");

-- CreateIndex
CREATE INDEX "tax_rates_kind_effective_from_effective_to_idx" ON "tax_rates"("kind", "effective_from", "effective_to");

-- CreateIndex
CREATE UNIQUE INDEX "tax_rates_kind_effective_from_key" ON "tax_rates"("kind", "effective_from");

-- CreateIndex
CREATE INDEX "tax_periods_status_idx" ON "tax_periods"("status");

-- CreateIndex
CREATE INDEX "tax_periods_start_date_end_date_idx" ON "tax_periods"("start_date", "end_date");

-- CreateIndex
CREATE UNIQUE INDEX "tax_periods_kind_year_sequence_key" ON "tax_periods"("kind", "year", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "document_sequences_document_type_key" ON "document_sequences"("document_type");

-- AddForeignKey
ALTER TABLE "tax_configurations" ADD CONSTRAINT "tax_configurations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_periods" ADD CONSTRAINT "tax_periods_locked_by_id_fkey" FOREIGN KEY ("locked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settings" ADD CONSTRAINT "settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- CHECK constraints (hand-written).
--
-- Prisma does not model CHECK constraints, so these are added here and left
-- alone by later migrations. They are the invariants that must hold even if a
-- bug, a script or a psql session bypasses the application layer.
-- ---------------------------------------------------------------------------

-- Exactly one business profile: the column is unique AND can only be true.
ALTER TABLE "business_profile"
  ADD CONSTRAINT "business_profile_singleton_check" CHECK ("singleton" = true);

-- A fiscal year starts in a real month.
ALTER TABLE "tax_configurations"
  ADD CONSTRAINT "tax_configurations_fiscal_month_check"
  CHECK ("fiscal_year_start_month" BETWEEN 1 AND 12);

-- An effective range cannot end before it starts. Half-open: effective_to is
-- the first day NOT covered, so it must be strictly greater.
ALTER TABLE "tax_configurations"
  ADD CONSTRAINT "tax_configurations_effective_range_check"
  CHECK ("effective_to" IS NULL OR "effective_to" > "effective_from");

ALTER TABLE "tax_configurations"
  ADD CONSTRAINT "tax_configurations_invoice_threshold_check"
  CHECK ("invoice_threshold" IS NULL OR "invoice_threshold" >= 0);

-- A rate is a percentage, not a fraction and not a negative number.
ALTER TABLE "tax_rates"
  ADD CONSTRAINT "tax_rates_rate_check" CHECK ("rate" >= 0 AND "rate" <= 100);

ALTER TABLE "tax_rates"
  ADD CONSTRAINT "tax_rates_effective_range_check"
  CHECK ("effective_to" IS NULL OR "effective_to" > "effective_from");

-- Periods are inclusive of both ends, so a single-day period is valid.
ALTER TABLE "tax_periods"
  ADD CONSTRAINT "tax_periods_date_range_check" CHECK ("end_date" >= "start_date");

ALTER TABLE "tax_periods"
  ADD CONSTRAINT "tax_periods_sequence_check" CHECK ("sequence" >= 1);

-- A locked period must record when it was locked.
ALTER TABLE "tax_periods"
  ADD CONSTRAINT "tax_periods_locked_at_check"
  CHECK (("status" <> 'LOCKED') OR ("locked_at" IS NOT NULL));

-- Document numbers start at 1 and pad to a sane width.
ALTER TABLE "document_sequences"
  ADD CONSTRAINT "document_sequences_next_number_check" CHECK ("next_number" >= 1);

ALTER TABLE "document_sequences"
  ADD CONSTRAINT "document_sequences_padding_check"
  CHECK ("padding" BETWEEN 1 AND 12);

-- An Authority to Print range is either absent or a valid, ordered range.
ALTER TABLE "document_sequences"
  ADD CONSTRAINT "document_sequences_range_check"
  CHECK (
    ("range_start" IS NULL AND "range_end" IS NULL)
    OR ("range_start" IS NOT NULL AND "range_end" IS NOT NULL
        AND "range_start" >= 1 AND "range_end" >= "range_start")
  );
