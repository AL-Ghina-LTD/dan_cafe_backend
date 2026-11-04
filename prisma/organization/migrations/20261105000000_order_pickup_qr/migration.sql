-- Order pickup QR (secure token + one-time consumption)
ALTER TABLE "orders"
  ADD COLUMN "pickup_qr_token" VARCHAR(64),
  ADD COLUMN "pickup_qr_token_hash" CHAR(64),
  ADD COLUMN "pickup_qr_consumed_at" TIMESTAMPTZ(3);

CREATE UNIQUE INDEX "orders_pickup_qr_token_key" ON "orders"("pickup_qr_token");
CREATE UNIQUE INDEX "orders_pickup_qr_token_hash_key" ON "orders"("pickup_qr_token_hash");
