-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "legal_name" VARCHAR(255) NOT NULL,
    "display_name" VARCHAR(255) NOT NULL,
    "default_locale" VARCHAR(10) NOT NULL,
    "default_timezone" VARCHAR(64) NOT NULL,
    "default_currency_code" CHAR(3) NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "contact_email" VARCHAR(255),
    "logo_url" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_admins" (
    "id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(255) NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "platform_admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_database_configs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "database_name" VARCHAR(128) NOT NULL,
    "host" VARCHAR(255) NOT NULL,
    "port" INTEGER NOT NULL DEFAULT 5432,
    "username" VARCHAR(128) NOT NULL,
    "password_secret_ref" VARCHAR(255) NOT NULL,
    "ssl_mode" VARCHAR(32) NOT NULL,
    "schema_version" VARCHAR(64),
    "pool_max_connections" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "organization_database_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_features" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "feature_key" VARCHAR(64) NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "config_json" JSONB,
    "enabled_at" TIMESTAMPTZ(3),
    "enabled_by_platform_admin_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "organization_features_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");

-- CreateIndex
CREATE INDEX "organizations_status_idx" ON "organizations"("status");

-- CreateIndex
CREATE UNIQUE INDEX "platform_admins_email_key" ON "platform_admins"("email");

-- CreateIndex
CREATE INDEX "platform_admins_status_idx" ON "platform_admins"("status");

-- CreateIndex
CREATE UNIQUE INDEX "organization_database_configs_organization_id_key" ON "organization_database_configs"("organization_id");

-- CreateIndex
CREATE INDEX "organization_database_configs_database_name_idx" ON "organization_database_configs"("database_name");

-- CreateIndex
CREATE INDEX "organization_features_organization_id_is_enabled_idx" ON "organization_features"("organization_id", "is_enabled");

-- CreateIndex
CREATE UNIQUE INDEX "organization_features_organization_id_feature_key_key" ON "organization_features"("organization_id", "feature_key");

-- AddForeignKey
ALTER TABLE "organization_database_configs" ADD CONSTRAINT "organization_database_configs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_features" ADD CONSTRAINT "organization_features_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_features" ADD CONSTRAINT "organization_features_enabled_by_platform_admin_id_fkey" FOREIGN KEY ("enabled_by_platform_admin_id") REFERENCES "platform_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
