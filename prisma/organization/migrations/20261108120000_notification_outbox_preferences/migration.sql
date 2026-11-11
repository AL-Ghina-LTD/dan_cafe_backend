-- Phase 2: customer notification preferences + durable outbox

CREATE TYPE "NotificationOutboxStatus" AS ENUM (
  'PENDING',
  'PROCESSING',
  'SENT',
  'PARTIAL',
  'FAILED',
  'SKIPPED_PREFERENCE',
  'SKIPPED_NO_DEVICES'
);

CREATE TABLE "customer_notification_preferences" (
    "customer_user_id" UUID NOT NULL,
    "order_management_enabled" BOOLEAN NOT NULL DEFAULT true,
    "system_alerts_enabled" BOOLEAN NOT NULL DEFAULT true,
    "loyalty_rewards_enabled" BOOLEAN NOT NULL DEFAULT true,
    "promotions_enabled" BOOLEAN NOT NULL DEFAULT false,
    "general_updates_enabled" BOOLEAN NOT NULL DEFAULT false,
    "promotions_opted_in_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_notification_preferences_pkey" PRIMARY KEY ("customer_user_id")
);

ALTER TABLE "customer_notification_preferences"
    ADD CONSTRAINT "customer_notification_preferences_customer_user_id_fkey"
    FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "notification_outbox" (
    "id" UUID NOT NULL,
    "idempotency_key" VARCHAR(191) NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "category" VARCHAR(64) NOT NULL,
    "event" VARCHAR(64) NOT NULL,
    "entity_type" VARCHAR(64) NOT NULL,
    "entity_id" VARCHAR(64),
    "order_id" UUID,
    "title_en" VARCHAR(255) NOT NULL,
    "title_ar" VARCHAR(255) NOT NULL,
    "body_en" TEXT NOT NULL,
    "body_ar" TEXT NOT NULL,
    "status" "NotificationOutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempt_count" SMALLINT NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL,
    "locked_at" TIMESTAMPTZ(3),
    "locked_by" VARCHAR(64),
    "last_error" TEXT,
    "sent_at" TIMESTAMPTZ(3),
    "devices_attempted" SMALLINT NOT NULL DEFAULT 0,
    "devices_succeeded" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notification_outbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "notification_outbox_idempotency_key_key" ON "notification_outbox"("idempotency_key");
CREATE INDEX "notification_outbox_status_next_attempt_at_idx" ON "notification_outbox"("status", "next_attempt_at");
CREATE INDEX "notification_outbox_customer_user_id_created_at_idx"
    ON "notification_outbox"("customer_user_id", "created_at" DESC);

ALTER TABLE "notification_outbox"
    ADD CONSTRAINT "notification_outbox_customer_user_id_fkey"
    FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
