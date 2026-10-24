-- L3: one organization-wide membership per customer user
CREATE TABLE "customer_memberships" (
    "id" UUID NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "membership_token" VARCHAR(64) NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_memberships_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "customer_memberships_customer_user_id_key" ON "customer_memberships"("customer_user_id");
CREATE UNIQUE INDEX "customer_memberships_token_hash_key" ON "customer_memberships"("token_hash");

ALTER TABLE "customer_memberships" ADD CONSTRAINT "customer_memberships_customer_user_id_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
