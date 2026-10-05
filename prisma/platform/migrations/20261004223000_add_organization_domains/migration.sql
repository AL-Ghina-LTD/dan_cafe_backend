-- CreateEnum
CREATE TYPE "OrganizationDomainPurpose" AS ENUM ('API', 'ADMIN', 'BRANCH');

-- CreateEnum
CREATE TYPE "OrganizationDomainStatus" AS ENUM ('ACTIVE', 'DISABLED');

-- CreateTable
CREATE TABLE "organization_domains" (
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

-- CreateIndex
CREATE UNIQUE INDEX "organization_domains_hostname_key" ON "organization_domains"("hostname");

-- CreateIndex
CREATE INDEX "organization_domains_organization_id_idx" ON "organization_domains"("organization_id");

-- CreateIndex
CREATE INDEX "organization_domains_hostname_status_idx" ON "organization_domains"("hostname", "status");

-- One primary domain per organization per purpose (API, ADMIN, BRANCH)
CREATE UNIQUE INDEX "organization_domains_one_primary_per_purpose_key"
ON "organization_domains"("organization_id", "purpose")
WHERE "is_primary" = true;

-- AddForeignKey
ALTER TABLE "organization_domains" ADD CONSTRAINT "organization_domains_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
