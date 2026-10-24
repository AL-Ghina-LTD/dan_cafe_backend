-- L6: loyalty redemption on orders + ledger uniqueness per order/type

ALTER TABLE "orders" ADD COLUMN "loyalty_points_redeemed" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN "loyalty_discount_minor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN "loyalty_redemption_config_snapshot_json" JSONB;
ALTER TABLE "orders" ADD COLUMN "loyalty_redemption_restored_at" TIMESTAMPTZ(3);

ALTER TABLE "loyalty_transactions" ADD COLUMN "redemption_config_snapshot_json" JSONB;

DROP INDEX IF EXISTS "loyalty_transactions_source_order_id_key";

CREATE UNIQUE INDEX "loyalty_transactions_source_order_id_type_key"
  ON "loyalty_transactions"("source_order_id", "type");
