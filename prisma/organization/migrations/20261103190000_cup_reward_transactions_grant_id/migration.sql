-- Align cup_reward_transactions with schema (grant link for earn/redeem/restore ledger)

ALTER TABLE "cup_reward_transactions"
  ADD COLUMN IF NOT EXISTS "cup_reward_grant_id" UUID;

ALTER TABLE "cup_reward_transactions"
  DROP CONSTRAINT IF EXISTS "cup_reward_transactions_cup_reward_grant_id_fkey";

ALTER TABLE "cup_reward_transactions"
  ADD CONSTRAINT "cup_reward_transactions_cup_reward_grant_id_fkey"
  FOREIGN KEY ("cup_reward_grant_id") REFERENCES "cup_reward_grants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
