-- Customer FCM device tokens (Phase 1 — registration only)

CREATE TYPE "CustomerDevicePlatform" AS ENUM ('ANDROID', 'IOS');
CREATE TYPE "CustomerDeviceLocale" AS ENUM ('EN', 'AR');

CREATE TABLE "customer_device_tokens" (
    "id" UUID NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "fcm_token" VARCHAR(512) NOT NULL,
    "installation_id" VARCHAR(128) NOT NULL,
    "platform" "CustomerDevicePlatform" NOT NULL,
    "app_version" VARCHAR(64),
    "locale" "CustomerDeviceLocale" NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_device_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "customer_device_tokens_customer_installation_key"
    ON "customer_device_tokens"("customer_user_id", "installation_id");

CREATE UNIQUE INDEX "customer_device_tokens_fcm_token_active_key"
    ON "customer_device_tokens"("fcm_token")
    WHERE "revoked_at" IS NULL;

CREATE INDEX "customer_device_tokens_customer_revoked_idx"
    ON "customer_device_tokens"("customer_user_id", "revoked_at");

ALTER TABLE "customer_device_tokens"
    ADD CONSTRAINT "customer_device_tokens_customer_user_id_fkey"
    FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
