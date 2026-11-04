-- Cup Reward C1 correction: branch participation replaces product eligibility

ALTER TABLE "branches" ADD COLUMN "cup_rewards_enabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "products" DROP COLUMN IF EXISTS "is_cup_reward_eligible";

ALTER TABLE "order_items" DROP COLUMN IF EXISTS "is_cup_reward_eligible_snapshot";
