-- Organization-level nearby-branch geofence configuration (mobile local notifications).

CREATE TABLE "organization_geofence_config" (
    "singleton_key" VARCHAR(16) NOT NULL,
    "geofence_enabled" BOOLEAN NOT NULL DEFAULT false,
    "geofence_radius_meters" INTEGER NOT NULL DEFAULT 150,
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "organization_geofence_config_pkey" PRIMARY KEY ("singleton_key"),
    CONSTRAINT "organization_geofence_config_radius_range_chk"
        CHECK ("geofence_radius_meters" >= 100 AND "geofence_radius_meters" <= 1000)
);

ALTER TABLE "organization_geofence_config" ADD CONSTRAINT "organization_geofence_config_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "organization_geofence_config" ("singleton_key", "geofence_enabled", "geofence_radius_meters", "updated_at")
VALUES ('default', false, 150, CURRENT_TIMESTAMP)
ON CONFLICT ("singleton_key") DO NOTHING;