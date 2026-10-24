-- L4: loyalty wallet, ledger, order loyalty processing marker
CREATE TYPE "LoyaltyTransactionType" AS ENUM ('EARN', 'REDEEM', 'REVERSAL', 'ADJUSTMENT');

ALTER TABLE "orders" ADD COLUMN "loyalty_processed_at" TIMESTAMPTZ(3);

CREATE TABLE "customer_loyalty_wallets" (
    "customer_user_id" UUID NOT NULL,
    "points_balance" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_loyalty_wallets_pkey" PRIMARY KEY ("customer_user_id"),
    CONSTRAINT "customer_loyalty_wallets_points_balance_nonneg" CHECK ("points_balance" >= 0)
);

CREATE TABLE "loyalty_transactions" (
    "id" UUID NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "type" "LoyaltyTransactionType" NOT NULL,
    "points_delta" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "source_order_id" UUID,
    "eligible_amount_minor" INTEGER,
    "earn_config_snapshot_json" JSONB,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_transactions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "loyalty_transactions_source_order_id_key" ON "loyalty_transactions"("source_order_id");
CREATE INDEX "loyalty_transactions_customer_user_id_created_at_idx" ON "loyalty_transactions"("customer_user_id", "created_at" DESC);

ALTER TABLE "customer_loyalty_wallets" ADD CONSTRAINT "customer_loyalty_wallets_customer_user_id_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_customer_user_id_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_source_order_id_fkey" FOREIGN KEY ("source_order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_customer_user_id_wallet_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "customer_loyalty_wallets"("customer_user_id") ON DELETE CASCADE ON UPDATE CASCADE;
