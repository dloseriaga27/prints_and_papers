-- CreateEnum
CREATE TYPE "IntegrationChannel" AS ENUM ('SHOPEE', 'TIKTOK_SHOP');

-- CreateEnum
CREATE TYPE "ExternalOrderStatus" AS ENUM ('RECEIVED', 'IMPORTED', 'FAILED', 'IGNORED');

-- CreateTable
CREATE TABLE "integration_accounts" (
    "id" TEXT NOT NULL,
    "channel" "IntegrationChannel" NOT NULL,
    "shop_reference" TEXT,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "webhook_secret" TEXT,
    "connected_at" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "integration_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_orders" (
    "id" TEXT NOT NULL,
    "channel" "IntegrationChannel" NOT NULL,
    "external_id" TEXT NOT NULL,
    "status" "ExternalOrderStatus" NOT NULL DEFAULT 'RECEIVED',
    "payload" JSONB NOT NULL,
    "error" TEXT,
    "order_id" TEXT,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),

    CONSTRAINT "external_orders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "integration_accounts_channel_key" ON "integration_accounts"("channel");

-- CreateIndex
CREATE UNIQUE INDEX "external_orders_order_id_key" ON "external_orders"("order_id");

-- CreateIndex
CREATE INDEX "external_orders_status_idx" ON "external_orders"("status");

-- CreateIndex
CREATE INDEX "external_orders_received_at_idx" ON "external_orders"("received_at");

-- CreateIndex
CREATE UNIQUE INDEX "external_orders_channel_external_id_key" ON "external_orders"("channel", "external_id");

-- AddForeignKey
ALTER TABLE "external_orders" ADD CONSTRAINT "external_orders_channel_fkey" FOREIGN KEY ("channel") REFERENCES "integration_accounts"("channel") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_orders" ADD CONSTRAINT "external_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
