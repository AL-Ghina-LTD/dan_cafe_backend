-- CreateEnum
CREATE TYPE "DanServiceEnquiryType" AS ENUM (
  'SUPPLY',
  'COLLABORATION',
  'FRANCHISE',
  'CAREERS',
  'CROP_SUPPLY',
  'CORNER',
  'PACKAGE',
  'SMALL_ORDER'
);

-- CreateEnum
CREATE TYPE "DanServiceEnquiryStatus" AS ENUM ('RECEIVED', 'IN_REVIEW', 'CLOSED');

-- CreateEnum
CREATE TYPE "DanServiceSampleType" AS ENUM ('CROP', 'CORNER', 'PACKAGE');

-- CreateTable
CREATE TABLE "dan_service_enquiries" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(32) NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "type" "DanServiceEnquiryType" NOT NULL,
    "status" "DanServiceEnquiryStatus" NOT NULL DEFAULT 'RECEIVED',
    "full_name" VARCHAR(200) NOT NULL,
    "phone_e164" VARCHAR(20) NOT NULL,
    "email" VARCHAR(200),
    "city" VARCHAR(120) NOT NULL,
    "business_name" VARCHAR(200),
    "products_and_quantities" TEXT,
    "extra_details" TEXT,
    "idea_and_goals" TEXT,
    "budget" VARCHAR(200),
    "franchise_type_and_location" TEXT,
    "preferred_role" VARCHAR(200),
    "experience" TEXT,
    "cv_url" VARCHAR(500),
    "quantity_kg" DECIMAL(12,3),
    "brewing_method" VARCHAR(200),
    "preferred_crop" VARCHAR(200),
    "occasion" VARCHAR(300),
    "venue" VARCHAR(500),
    "starts_at" TIMESTAMPTZ(3),
    "cup_count" INTEGER,
    "drink_product_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "notes" TEXT,
    "corner_id" VARCHAR(64),
    "sample_type" "DanServiceSampleType",
    "sample_id" VARCHAR(64),
    "sample_snapshot" JSONB,
    "illustrative" BOOLEAN NOT NULL DEFAULT true,
    "is_quote" BOOLEAN NOT NULL DEFAULT false,
    "is_booking" BOOLEAN NOT NULL DEFAULT false,
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "dan_service_enquiries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "dan_service_enquiries_reference_key" ON "dan_service_enquiries"("reference");

-- CreateIndex
CREATE INDEX "dan_service_enquiries_customer_user_id_submitted_at_idx" ON "dan_service_enquiries"("customer_user_id", "submitted_at" DESC);

-- CreateIndex
CREATE INDEX "dan_service_enquiries_type_status_submitted_at_idx" ON "dan_service_enquiries"("type", "status", "submitted_at" DESC);

-- CreateIndex
CREATE INDEX "dan_service_enquiries_status_submitted_at_idx" ON "dan_service_enquiries"("status", "submitted_at" DESC);

-- AddForeignKey
ALTER TABLE "dan_service_enquiries"
ADD CONSTRAINT "dan_service_enquiries_customer_user_id_fkey"
FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
