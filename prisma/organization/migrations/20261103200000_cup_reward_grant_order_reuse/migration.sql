-- Allow multiple orders to reference the same cup reward grant over time (audit/history).
-- Active redemption is enforced by grant status + row locking, not a permanent unique FK.

DROP INDEX IF EXISTS "orders_cup_reward_grant_id_key";

CREATE INDEX IF NOT EXISTS "orders_cup_reward_grant_id_idx"
  ON "orders"("cup_reward_grant_id");
