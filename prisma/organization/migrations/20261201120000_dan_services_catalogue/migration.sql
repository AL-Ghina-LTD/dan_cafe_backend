-- Dan Services tenant-scoped catalogue (bilingual, admin-managed)

CREATE TYPE "DanServiceWeekday" AS ENUM (
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY'
);

CREATE TABLE "dan_service_roasteries" (
    "id" VARCHAR(32) NOT NULL,
    "title_en" VARCHAR(200) NOT NULL,
    "title_ar" VARCHAR(200) NOT NULL,
    "headline_en" VARCHAR(500) NOT NULL,
    "headline_ar" VARCHAR(500) NOT NULL,
    "subline_en" VARCHAR(500) NOT NULL,
    "subline_ar" VARCHAR(500) NOT NULL,
    "google_listing_name_en" VARCHAR(255) NOT NULL,
    "google_listing_name_ar" VARCHAR(255) NOT NULL,
    "address_en" VARCHAR(500) NOT NULL,
    "address_ar" VARCHAR(500) NOT NULL,
    "phone_e164" VARCHAR(20) NOT NULL,
    "phone_display" VARCHAR(32) NOT NULL,
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "maps_url" VARCHAR(500) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Riyadh',
    "source_checked_on" VARCHAR(16),
    "source_note_en" TEXT,
    "source_note_ar" TEXT,
    "notice_en" TEXT NOT NULL,
    "notice_ar" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "dan_service_roasteries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "dan_service_roastery_hours" (
    "id" UUID NOT NULL,
    "roastery_id" VARCHAR(32) NOT NULL DEFAULT 'roastery',
    "day" "DanServiceWeekday" NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "open" VARCHAR(5),
    "close" VARCHAR(5),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "dan_service_roastery_hours_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dan_service_roastery_hours_roastery_id_day_key"
    ON "dan_service_roastery_hours"("roastery_id", "day");

CREATE TABLE "dan_service_roastery_hours_display_lines" (
    "id" UUID NOT NULL,
    "roastery_id" VARCHAR(32) NOT NULL DEFAULT 'roastery',
    "text_en" VARCHAR(200) NOT NULL,
    "text_ar" VARCHAR(200) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "dan_service_roastery_hours_display_lines_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "dan_service_roastery_hours_display_lines_roastery_id_sort_order_idx"
    ON "dan_service_roastery_hours_display_lines"("roastery_id", "sort_order");

CREATE TABLE "dan_service_crops" (
    "id" VARCHAR(64) NOT NULL,
    "name_en" VARCHAR(200) NOT NULL,
    "name_ar" VARCHAR(200) NOT NULL,
    "process_en" VARCHAR(200) NOT NULL,
    "process_ar" VARCHAR(200) NOT NULL,
    "roast_en" VARCHAR(200) NOT NULL,
    "roast_ar" VARCHAR(200) NOT NULL,
    "notes_en" TEXT NOT NULL,
    "notes_ar" TEXT NOT NULL,
    "brew_en" VARCHAR(200) NOT NULL,
    "brew_ar" VARCHAR(200) NOT NULL,
    "form" VARCHAR(32) NOT NULL DEFAULT 'WHOLE_BEAN',
    "pack_weight_kg" DECIMAL(8,3) NOT NULL DEFAULT 1,
    "price" DECIMAL(12,2) NOT NULL,
    "currency_code" VARCHAR(8) NOT NULL DEFAULT 'SAR',
    "illustrative" BOOLEAN NOT NULL DEFAULT true,
    "price_line_en" VARCHAR(255) NOT NULL,
    "price_line_ar" VARCHAR(255) NOT NULL,
    "pack_line_en" VARCHAR(255) NOT NULL,
    "pack_line_ar" VARCHAR(255) NOT NULL,
    "disclaimer_en" TEXT NOT NULL,
    "disclaimer_ar" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "dan_service_crops_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "dan_service_crops_is_active_sort_order_idx"
    ON "dan_service_crops"("is_active", "sort_order");

CREATE TABLE "dan_service_corners" (
    "id" VARCHAR(64) NOT NULL,
    "name_en" VARCHAR(200) NOT NULL,
    "name_ar" VARCHAR(200) NOT NULL,
    "size_en" VARCHAR(64) NOT NULL,
    "size_ar" VARCHAR(64) NOT NULL,
    "setup_en" VARCHAR(500) NOT NULL,
    "setup_ar" VARCHAR(500) NOT NULL,
    "detail_en" TEXT NOT NULL,
    "detail_ar" TEXT NOT NULL,
    "baristas" INTEGER NOT NULL DEFAULT 1,
    "price" DECIMAL(12,2) NOT NULL,
    "currency_code" VARCHAR(8) NOT NULL DEFAULT 'SAR',
    "illustrative" BOOLEAN NOT NULL DEFAULT true,
    "notice_en" TEXT NOT NULL,
    "notice_ar" TEXT NOT NULL,
    "concept_notice_en" TEXT NOT NULL,
    "concept_notice_ar" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "dan_service_corners_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "dan_service_corners_is_active_sort_order_idx"
    ON "dan_service_corners"("is_active", "sort_order");

CREATE TABLE "dan_service_corner_choices" (
    "id" VARCHAR(64) NOT NULL,
    "name_en" VARCHAR(200) NOT NULL,
    "name_ar" VARCHAR(200) NOT NULL,
    "priced" BOOLEAN NOT NULL DEFAULT false,
    "price" DECIMAL(12,2),
    "currency_code" VARCHAR(8),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "dan_service_corner_choices_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "dan_service_corner_choices_is_active_sort_order_idx"
    ON "dan_service_corner_choices"("is_active", "sort_order");

CREATE TABLE "dan_service_packages" (
    "id" VARCHAR(64) NOT NULL,
    "name_en" VARCHAR(200) NOT NULL,
    "name_ar" VARCHAR(200) NOT NULL,
    "cups" INTEGER NOT NULL,
    "hours" INTEGER NOT NULL,
    "baristas" INTEGER NOT NULL DEFAULT 1,
    "corner_id" VARCHAR(64) NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "currency_code" VARCHAR(8) NOT NULL DEFAULT 'SAR',
    "illustrative" BOOLEAN NOT NULL DEFAULT true,
    "notice_en" TEXT NOT NULL,
    "notice_ar" TEXT NOT NULL,
    "concept_notice_en" TEXT NOT NULL,
    "concept_notice_ar" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "dan_service_packages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "dan_service_packages_is_active_sort_order_idx"
    ON "dan_service_packages"("is_active", "sort_order");
CREATE INDEX "dan_service_packages_corner_id_idx" ON "dan_service_packages"("corner_id");

CREATE TABLE "dan_service_crops_pages" (
    "id" VARCHAR(32) NOT NULL,
    "title_en" VARCHAR(200) NOT NULL,
    "title_ar" VARCHAR(200) NOT NULL,
    "headline_en" VARCHAR(500) NOT NULL,
    "headline_ar" VARCHAR(500) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "dan_service_crops_pages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "dan_service_enquiry_idempotency_keys" (
    "id" UUID NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_fingerprint" CHAR(64) NOT NULL,
    "enquiry_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dan_service_enquiry_idempotency_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dan_service_enquiry_idempotency_keys_enquiry_id_key"
    ON "dan_service_enquiry_idempotency_keys"("enquiry_id");
CREATE UNIQUE INDEX "dan_service_enquiry_idempotency_keys_customer_user_id_idempotency_key_key"
    ON "dan_service_enquiry_idempotency_keys"("customer_user_id", "idempotency_key");

CREATE INDEX "dan_service_enquiries_reference_idx" ON "dan_service_enquiries"("reference");
CREATE INDEX "dan_service_enquiries_full_name_idx" ON "dan_service_enquiries"("full_name");
CREATE INDEX "dan_service_enquiries_phone_e164_idx" ON "dan_service_enquiries"("phone_e164");

ALTER TABLE "dan_service_roastery_hours"
ADD CONSTRAINT "dan_service_roastery_hours_roastery_id_fkey"
FOREIGN KEY ("roastery_id") REFERENCES "dan_service_roasteries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "dan_service_roastery_hours_display_lines"
ADD CONSTRAINT "dan_service_roastery_hours_display_lines_roastery_id_fkey"
FOREIGN KEY ("roastery_id") REFERENCES "dan_service_roasteries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "dan_service_packages"
ADD CONSTRAINT "dan_service_packages_corner_id_fkey"
FOREIGN KEY ("corner_id") REFERENCES "dan_service_corners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "dan_service_enquiry_idempotency_keys"
ADD CONSTRAINT "dan_service_enquiry_idempotency_keys_customer_user_id_fkey"
FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "dan_service_enquiry_idempotency_keys"
ADD CONSTRAINT "dan_service_enquiry_idempotency_keys_enquiry_id_fkey"
FOREIGN KEY ("enquiry_id") REFERENCES "dan_service_enquiries"("id") ON DELETE CASCADE ON UPDATE CASCADE;