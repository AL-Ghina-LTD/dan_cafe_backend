-- ORDERS V1 Phase A: core order tables

CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED');
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PENDING', 'PAID', 'FAILED', 'REFUNDED');
CREATE TYPE "BranchAcceptanceStatus" AS ENUM ('AWAITING_RESPONSE', 'ACCEPTED', 'DECLINED', 'TIMED_OUT');

CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "order_number" VARCHAR(32) NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "payment_status" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "branch_acceptance_status" "BranchAcceptanceStatus" NOT NULL DEFAULT 'AWAITING_RESPONSE',
    "branch_response_deadline_at" TIMESTAMPTZ(3),
    "branch_accepted_at" TIMESTAMPTZ(3),
    "branch_declined_at" TIMESTAMPTZ(3),
    "branch_response_missed_at" TIMESTAMPTZ(3),
    "currency_code" CHAR(3) NOT NULL DEFAULT 'SAR',
    "subtotal_amount_minor" INTEGER NOT NULL,
    "total_amount_minor" INTEGER NOT NULL,
    "pickup_at" TIMESTAMPTZ(3) NOT NULL,
    "branch_timezone" VARCHAR(64) NOT NULL,
    "branch_code" VARCHAR(32) NOT NULL,
    "branch_name_en" VARCHAR(255) NOT NULL,
    "branch_name_ar" VARCHAR(255) NOT NULL,
    "customer_note" TEXT,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancellation_reason" TEXT,
    "paid_at" TIMESTAMPTZ(3),
    "refund_outcome" VARCHAR(32),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "orders_order_number_key" ON "orders"("order_number");
CREATE INDEX "orders_customer_user_id_created_at_idx" ON "orders"("customer_user_id", "created_at" DESC);
CREATE INDEX "orders_branch_id_status_pickup_at_idx" ON "orders"("branch_id", "status", "pickup_at");
CREATE INDEX "orders_branch_id_branch_acceptance_status_branch_response_deadline_at_idx" ON "orders"("branch_id", "branch_acceptance_status", "branch_response_deadline_at");
CREATE INDEX "orders_payment_status_idx" ON "orders"("payment_status");

ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_user_id_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_code" VARCHAR(64) NOT NULL,
    "product_name_en" VARCHAR(255) NOT NULL,
    "product_name_ar" VARCHAR(255) NOT NULL,
    "unit_price_amount_minor" INTEGER NOT NULL,
    "quantity" SMALLINT NOT NULL,
    "line_total_amount_minor" INTEGER NOT NULL,
    "sort_order" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");

ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "order_status_events" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "from_status" "OrderStatus",
    "to_status" "OrderStatus" NOT NULL,
    "actor_user_id" UUID,
    "actor_role_key" VARCHAR(64),
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_status_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "order_status_events_order_id_created_at_idx" ON "order_status_events"("order_id", "created_at" ASC);

ALTER TABLE "order_status_events" ADD CONSTRAINT "order_status_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_status_events" ADD CONSTRAINT "order_status_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "order_create_idempotency_keys" (
    "id" UUID NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_fingerprint" CHAR(64) NOT NULL,
    "order_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3),

    CONSTRAINT "order_create_idempotency_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "order_create_idempotency_keys_order_id_key" ON "order_create_idempotency_keys"("order_id");
CREATE UNIQUE INDEX "order_create_idempotency_keys_customer_user_id_idempotency_key_key" ON "order_create_idempotency_keys"("customer_user_id", "idempotency_key");

ALTER TABLE "order_create_idempotency_keys" ADD CONSTRAINT "order_create_idempotency_keys_customer_user_id_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_create_idempotency_keys" ADD CONSTRAINT "order_create_idempotency_keys_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "order_number_daily_sequences" (
    "sequence_date" DATE NOT NULL,
    "last_value" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "order_number_daily_sequences_pkey" PRIMARY KEY ("sequence_date")
);
