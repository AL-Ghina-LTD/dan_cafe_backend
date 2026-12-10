-- Tenant identity tables (idempotent: safe when legacy platform migrations already created them on a shared DB)

DO $$ BEGIN
  CREATE TYPE "OrganizationDomainPurpose" AS ENUM ('API', 'ADMIN', 'BRANCH');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "OrganizationDomainStatus" AS ENUM ('ACTIVE', 'DISABLED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "organizations" (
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

CREATE UNIQUE INDEX IF NOT EXISTS "organizations_slug_key" ON "organizations"("slug");
CREATE INDEX IF NOT EXISTS "organizations_status_idx" ON "organizations"("status");

CREATE TABLE IF NOT EXISTS "organization_domains" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "hostname" VARCHAR(255) NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "purpose" "OrganizationDomainPurpose" NOT NULL,
    "status" "OrganizationDomainStatus" NOT NULL DEFAULT 'DISABLED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "organization_domains_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "organization_domains_hostname_key" ON "organization_domains"("hostname");
CREATE INDEX IF NOT EXISTS "organization_domains_organization_id_idx" ON "organization_domains"("organization_id");
CREATE INDEX IF NOT EXISTS "organization_domains_hostname_status_idx" ON "organization_domains"("hostname", "status");

CREATE UNIQUE INDEX IF NOT EXISTS "organization_domains_one_primary_per_purpose_key"
ON "organization_domains"("organization_id", "purpose")
WHERE "is_primary" = true;

DO $$ BEGIN
  ALTER TABLE "organization_domains" ADD CONSTRAINT "organization_domains_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;