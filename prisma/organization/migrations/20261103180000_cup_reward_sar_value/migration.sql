-- Cup Reward: fixed SAR value grants (FIFO), remove free-product order fields

CREATE TYPE "CupRewardGrantStatus" AS ENUM ('AVAILABLE', 'REDEEMED');

CREATE TABLE "cup_reward_grants" (
  "id" UUID NOT NULL,
  "customer_user_id" UUID NOT NULL,
  "reward_value_minor" INTEGER NOT NULL,
  "config_snapshot_json" JSONB,
  "earned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "status" "CupRewardGrantStatus" NOT NULL DEFAULT 'AVAILABLE',
  "redeemed_at" TIMESTAMPTZ(3),
  "redeemed_order_id" UUID,

  CONSTRAINT "cup_reward_grants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cup_reward_grants_redeemed_order_id_key"
  ON "cup_reward_grants"("redeemed_order_id");

CREATE INDEX "cup_reward_grants_customer_status_earned_idx"
  ON "cup_reward_grants"("customer_user_id", "status", "earned_at");

ALTER TABLE "cup_reward_grants"
  ADD CONSTRAINT "cup_reward_grants_customer_user_id_fkey"
  FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "cup_reward_grants"
  ADD CONSTRAINT "cup_reward_grants_redeemed_order_id_fkey"
  FOREIGN KEY ("redeemed_order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill one grant per legacy available_free_cups at default 1500 minor (15 SAR)
INSERT INTO "cup_reward_grants" ("id", "customer_user_id", "reward_value_minor", "config_snapshot_json", "earned_at", "status")
SELECT gen_random_uuid(), a."customer_user_id", 1500, '{"rewardValueMinor":1500,"migrated":true}'::jsonb, NOW(), 'AVAILABLE'
FROM "customer_cup_reward_accounts" a
CROSS JOIN LATERAL generate_series(1, GREATEST(a."available_free_cups", 0)) AS s(n)
WHERE a."available_free_cups" > 0;

ALTER TABLE "orders" ADD COLUMN "cup_reward_grant_id" UUID;
ALTER TABLE "orders" ADD COLUMN "cup_reward_value_minor" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "orders" DROP COLUMN IF EXISTS "cup_reward_order_item_id";
ALTER TABLE "orders" DROP COLUMN IF EXISTS "cup_reward_product_id";
ALTER TABLE "orders" DROP COLUMN IF EXISTS "cup_reward_product_name_en";
ALTER TABLE "orders" DROP COLUMN IF EXISTS "cup_reward_product_name_ar";

CREATE UNIQUE INDEX "orders_cup_reward_grant_id_key" ON "orders"("cup_reward_grant_id");

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_cup_reward_grant_id_fkey"
  FOREIGN KEY ("cup_reward_grant_id") REFERENCES "cup_reward_grants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "cup_reward_transactions" ADD COLUMN "reward_value_minor" INTEGER;
