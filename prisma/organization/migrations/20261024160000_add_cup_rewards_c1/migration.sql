-- Cup Reward Program C1: product eligibility, accounts, ledger, order snapshots

ALTER TABLE "products" ADD COLUMN "is_cup_reward_eligible" BOOLEAN NOT NULL DEFAULT false;

CREATE TYPE "CupRewardTransactionType" AS ENUM (
  'STAMP_EARNED',
  'FREE_CUP_EARNED',
  'FREE_CUP_REDEEMED',
  'REWARD_RESTORED'
);

CREATE TABLE "customer_cup_reward_accounts" (
  "customer_user_id" UUID NOT NULL,
  "current_progress" INTEGER NOT NULL DEFAULT 0,
  "available_free_cups" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "customer_cup_reward_accounts_pkey" PRIMARY KEY ("customer_user_id")
);

CREATE TABLE "cup_reward_transactions" (
  "id" UUID NOT NULL,
  "customer_user_id" UUID NOT NULL,
  "type" "CupRewardTransactionType" NOT NULL,
  "progress_delta" INTEGER NOT NULL DEFAULT 0,
  "progress_after" INTEGER NOT NULL DEFAULT 0,
  "available_free_cups_delta" INTEGER NOT NULL DEFAULT 0,
  "available_free_cups_after" INTEGER NOT NULL DEFAULT 0,
  "source_order_id" UUID,
  "config_snapshot_json" JSONB,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "cup_reward_transactions_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "order_items" ADD COLUMN "is_cup_reward_eligible_snapshot" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "orders" ADD COLUMN "cup_processed_at" TIMESTAMPTZ(3);
ALTER TABLE "orders" ADD COLUMN "cup_reward_used" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "orders" ADD COLUMN "cup_reward_discount_minor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN "cup_reward_order_item_id" UUID;
ALTER TABLE "orders" ADD COLUMN "cup_reward_product_id" UUID;
ALTER TABLE "orders" ADD COLUMN "cup_reward_product_name_en" VARCHAR(255);
ALTER TABLE "orders" ADD COLUMN "cup_reward_product_name_ar" VARCHAR(255);
ALTER TABLE "orders" ADD COLUMN "cup_reward_config_snapshot_json" JSONB;
ALTER TABLE "orders" ADD COLUMN "cup_reward_restored_at" TIMESTAMPTZ(3);

CREATE UNIQUE INDEX "cup_reward_transactions_source_order_id_type_key"
  ON "cup_reward_transactions"("source_order_id", "type");

CREATE INDEX "cup_reward_transactions_customer_user_id_created_at_idx"
  ON "cup_reward_transactions"("customer_user_id", "created_at" DESC);

ALTER TABLE "customer_cup_reward_accounts"
  ADD CONSTRAINT "customer_cup_reward_accounts_customer_user_id_fkey"
  FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "cup_reward_transactions"
  ADD CONSTRAINT "cup_reward_transactions_customer_user_id_fkey"
  FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "cup_reward_transactions"
  ADD CONSTRAINT "cup_reward_transactions_source_order_id_fkey"
  FOREIGN KEY ("source_order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
