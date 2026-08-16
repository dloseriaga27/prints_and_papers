-- CreateEnum
CREATE TYPE "PricingType" AS ENUM ('FIXED', 'QUANTITY', 'AREA_SQFT', 'AREA_SQM', 'LENGTH', 'PAGES', 'HOURS', 'CUSTOM');

-- CreateEnum
CREATE TYPE "TaxCategory" AS ENUM ('TAXABLE', 'VAT_EXEMPT', 'ZERO_RATED', 'NON_TAXABLE');

-- CreateEnum
CREATE TYPE "LengthUnit" AS ENUM ('mm', 'cm', 'm', 'in', 'ft');

-- CreateEnum
CREATE TYPE "ProductType" AS ENUM ('PHYSICAL_PRODUCT', 'PRINTING_SERVICE', 'CUSTOM_PRODUCT', 'SERVICE');

-- CreateTable
CREATE TABLE "categories" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category_id" TEXT,
    "product_type" "ProductType" NOT NULL,
    "pricing_type" "PricingType" NOT NULL,
    "tax_category" "TaxCategory" NOT NULL DEFAULT 'NON_TAXABLE',
    "dimension_unit" "LengthUnit",
    "price_unit" "LengthUnit",
    "minimum_charge" DECIMAL(12,2),
    "track_inventory" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_prices" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "cost" DECIMAL(12,2),
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "reason" TEXT,
    "changed_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_prices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_name_key" ON "categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE INDEX "categories_is_active_sort_order_idx" ON "categories"("is_active", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateIndex
CREATE INDEX "products_is_active_idx" ON "products"("is_active");

-- CreateIndex
CREATE INDEX "products_category_id_idx" ON "products"("category_id");

-- CreateIndex
CREATE INDEX "products_product_type_idx" ON "products"("product_type");

-- CreateIndex
CREATE INDEX "products_name_idx" ON "products"("name");

-- CreateIndex
CREATE INDEX "product_prices_product_id_effective_from_effective_to_idx" ON "product_prices"("product_id", "effective_from", "effective_to");

-- CreateIndex
CREATE UNIQUE INDEX "product_prices_product_id_effective_from_key" ON "product_prices"("product_id", "effective_from");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- CHECK constraints (hand-written; Prisma does not model them).
-- ---------------------------------------------------------------------------

-- A price is money: never negative. Zero is allowed for a giveaway line.
ALTER TABLE "product_prices"
  ADD CONSTRAINT "product_prices_price_check" CHECK ("price" >= 0);

ALTER TABLE "product_prices"
  ADD CONSTRAINT "product_prices_cost_check"
  CHECK ("cost" IS NULL OR "cost" >= 0);

-- Half-open range: effective_to is the first day NOT covered, so it must be
-- strictly later than the start.
ALTER TABLE "product_prices"
  ADD CONSTRAINT "product_prices_effective_range_check"
  CHECK ("effective_to" IS NULL OR "effective_to" > "effective_from");

ALTER TABLE "products"
  ADD CONSTRAINT "products_minimum_charge_check"
  CHECK ("minimum_charge" IS NULL OR "minimum_charge" >= 0);

-- SKU and name identify the product on paperwork; neither may be blank.
ALTER TABLE "products"
  ADD CONSTRAINT "products_sku_present_check" CHECK (BTRIM("sku") <> '');

ALTER TABLE "products"
  ADD CONSTRAINT "products_name_present_check" CHECK (BTRIM("name") <> '');

-- Area and length pricing are meaningless without knowing the unit the
-- customer's measurements are in.
ALTER TABLE "products"
  ADD CONSTRAINT "products_dimension_unit_required_check"
  CHECK (
    "pricing_type" NOT IN ('AREA_SQFT', 'AREA_SQM', 'LENGTH')
    OR "dimension_unit" IS NOT NULL
  );
