-- L2: dynamic business configuration (settings + audit)

CREATE TABLE "business_settings" (
    "key" VARCHAR(128) NOT NULL,
    "value_json" JSONB NOT NULL,
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "business_settings_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "business_configuration_audits" (
    "id" UUID NOT NULL,
    "config_key" VARCHAR(128) NOT NULL,
    "previous_value_json" JSONB,
    "new_value_json" JSONB NOT NULL,
    "changed_by_user_id" UUID,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "business_configuration_audits_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "business_configuration_audits_config_key_changed_at_idx" ON "business_configuration_audits"("config_key", "changed_at" DESC);
CREATE INDEX "business_configuration_audits_changed_at_idx" ON "business_configuration_audits"("changed_at" DESC);

ALTER TABLE "business_settings" ADD CONSTRAINT "business_settings_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "business_configuration_audits" ADD CONSTRAINT "business_configuration_audits_changed_by_user_id_fkey" FOREIGN KEY ("changed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
