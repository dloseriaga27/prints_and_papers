-- CreateEnum
CREATE TYPE "MaterialUnit" AS ENUM ('PIECE', 'SHEET', 'ROLL', 'METER', 'SQUARE_METER', 'SQUARE_FOOT', 'LITER', 'KILOGRAM', 'BOX');

-- CreateEnum
CREATE TYPE "InventoryMovementType" AS ENUM ('INITIAL_STOCK', 'PURCHASE', 'SALE', 'PRODUCTION_USAGE', 'ADJUSTMENT', 'RETURN', 'DAMAGE', 'WASTAGE', 'TRANSFER_IN', 'TRANSFER_OUT', 'REVERSAL');

-- CreateTable
CREATE TABLE "materials" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT,
    "unit" "MaterialUnit" NOT NULL,
    "cost_per_unit" DECIMAL(12,4) NOT NULL,
    "reorder_level" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" TEXT NOT NULL,
    "material_id" TEXT NOT NULL,
    "type" "InventoryMovementType" NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit_cost" DECIMAL(12,4),
    "reference_type" TEXT,
    "reference_id" TEXT,
    "reason" TEXT,
    "reversal_of_id" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "materials_sku_key" ON "materials"("sku");

-- CreateIndex
CREATE INDEX "materials_is_active_idx" ON "materials"("is_active");

-- CreateIndex
CREATE INDEX "materials_category_idx" ON "materials"("category");

-- CreateIndex
CREATE INDEX "materials_name_idx" ON "materials"("name");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_movements_reversal_of_id_key" ON "inventory_movements"("reversal_of_id");

-- CreateIndex
CREATE INDEX "inventory_movements_material_id_created_at_idx" ON "inventory_movements"("material_id", "created_at");

-- CreateIndex
CREATE INDEX "inventory_movements_type_idx" ON "inventory_movements"("type");

-- CreateIndex
CREATE INDEX "inventory_movements_reference_type_reference_id_idx" ON "inventory_movements"("reference_type", "reference_id");

-- AddForeignKey
ALTER TABLE "materials" ADD CONSTRAINT "materials_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "inventory_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- CHECK constraints (hand-written; Prisma does not model them).
-- ---------------------------------------------------------------------------

-- Costs and reorder levels are quantities, never negative.
ALTER TABLE "materials"
  ADD CONSTRAINT "materials_cost_check" CHECK ("cost_per_unit" >= 0);

ALTER TABLE "materials"
  ADD CONSTRAINT "materials_reorder_check" CHECK ("reorder_level" >= 0);

ALTER TABLE "materials"
  ADD CONSTRAINT "materials_sku_present_check" CHECK (BTRIM("sku") <> '');

ALTER TABLE "materials"
  ADD CONSTRAINT "materials_name_present_check" CHECK (BTRIM("name") <> '');

-- A movement of zero moves nothing; it would only pad the ledger.
ALTER TABLE "inventory_movements"
  ADD CONSTRAINT "inventory_movements_quantity_check" CHECK ("quantity" <> 0);

ALTER TABLE "inventory_movements"
  ADD CONSTRAINT "inventory_movements_cost_check"
  CHECK ("unit_cost" IS NULL OR "unit_cost" >= 0);

-- The sign convention, enforced by the database rather than trusted to the
-- application: inbound types may only add, outbound types may only remove.
-- ADJUSTMENT and REVERSAL are deliberately unconstrained — they go either way.
ALTER TABLE "inventory_movements"
  ADD CONSTRAINT "inventory_movements_direction_check"
  CHECK (
    ("type" IN ('INITIAL_STOCK', 'PURCHASE', 'RETURN', 'TRANSFER_IN') AND "quantity" > 0)
    OR ("type" IN ('SALE', 'PRODUCTION_USAGE', 'DAMAGE', 'WASTAGE', 'TRANSFER_OUT') AND "quantity" < 0)
    OR ("type" IN ('ADJUSTMENT', 'REVERSAL'))
  );

-- Stock leaving without an explanation is how shrinkage hides.
ALTER TABLE "inventory_movements"
  ADD CONSTRAINT "inventory_movements_reason_check"
  CHECK (
    "type" NOT IN ('ADJUSTMENT', 'DAMAGE', 'WASTAGE')
    OR COALESCE(NULLIF(BTRIM("reason"), ''), '') <> ''
  );

-- Only a REVERSAL may point at the row it undoes.
ALTER TABLE "inventory_movements"
  ADD CONSTRAINT "inventory_movements_reversal_check"
  CHECK ("reversal_of_id" IS NULL OR "type" = 'REVERSAL');
