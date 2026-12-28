-- Developer OTP: allowlisted test numbers with a fixed, hashed code. Additive only; off by default.

ALTER TYPE "OtpDeliveryChannel" ADD VALUE 'DEVELOPER';

ALTER TABLE "users" ADD COLUMN "is_developer_account" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "developer_otp_entries" (
    "id" UUID NOT NULL,
    "phone_e164" VARCHAR(20) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "otp_hash" VARCHAR(255) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "failed_attempts" SMALLINT NOT NULL DEFAULT 0,
    "locked_at" TIMESTAMPTZ(3),
    "last_used_at" TIMESTAMPTZ(3),
    "created_by_user_id" UUID,
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "developer_otp_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "developer_otp_entries_phone_chk" CHECK ("phone_e164" LIKE '+966%' OR "phone_e164" LIKE '+92%')
);

CREATE TABLE "developer_otp_settings" (
    "singleton_key" VARCHAR(16) NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "developer_otp_settings_pkey" PRIMARY KEY ("singleton_key")
);

CREATE TABLE "developer_otp_audits" (
    "id" UUID NOT NULL,
    "action" VARCHAR(32) NOT NULL,
    "entry_id" UUID,
    "phone_masked" VARCHAR(20),
    "label" VARCHAR(100),
    "actor_user_id" UUID,
    "ip_address" INET,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "developer_otp_audits_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "otp_challenges" ADD COLUMN "developer_entry_id" UUID;

CREATE UNIQUE INDEX "developer_otp_entries_phone_e164_key" ON "developer_otp_entries"("phone_e164");
CREATE INDEX "developer_otp_audits_created_at_idx" ON "developer_otp_audits"("created_at" DESC);
CREATE INDEX "otp_challenges_developer_entry_id_idx" ON "otp_challenges"("developer_entry_id");

ALTER TABLE "otp_challenges" ADD CONSTRAINT "otp_challenges_developer_entry_id_fkey" FOREIGN KEY ("developer_entry_id") REFERENCES "developer_otp_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "developer_otp_entries" ADD CONSTRAINT "developer_otp_entries_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "developer_otp_entries" ADD CONSTRAINT "developer_otp_entries_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "developer_otp_settings" ADD CONSTRAINT "developer_otp_settings_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "developer_otp_audits" ADD CONSTRAINT "developer_otp_audits_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "developer_otp_settings" ("singleton_key", "enabled", "updated_at")
VALUES ('default', false, CURRENT_TIMESTAMP)
ON CONFLICT ("singleton_key") DO NOTHING;
