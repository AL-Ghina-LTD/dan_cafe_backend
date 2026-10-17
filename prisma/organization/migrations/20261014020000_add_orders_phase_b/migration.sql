-- Orders Phase B: cancellation requests + exactly-once stock restoration marker

CREATE TYPE "CancellationRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "orders" ADD COLUMN "stock_restored_at" TIMESTAMPTZ(3);

CREATE TABLE "order_cancellation_requests" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "status" "CancellationRequestStatus" NOT NULL,
    "requested_reason" TEXT,
    "requested_at" TIMESTAMPTZ(3) NOT NULL,
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_cancellation_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "order_cancellation_requests_order_id_key" ON "order_cancellation_requests"("order_id");
CREATE INDEX "order_cancellation_requests_status_requested_at_idx" ON "order_cancellation_requests"("status", "requested_at");

ALTER TABLE "order_cancellation_requests" ADD CONSTRAINT "order_cancellation_requests_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_cancellation_requests" ADD CONSTRAINT "order_cancellation_requests_customer_user_id_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_cancellation_requests" ADD CONSTRAINT "order_cancellation_requests_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
