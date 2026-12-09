-- CreateTable
CREATE TABLE "customer_product_favourites" (
    "id" UUID NOT NULL,
    "customer_user_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_product_favourites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customer_product_favourites_customer_user_id_created_at_idx" ON "customer_product_favourites"("customer_user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "customer_product_favourites_customer_user_id_product_id_key" ON "customer_product_favourites"("customer_user_id", "product_id");

-- AddForeignKey
ALTER TABLE "customer_product_favourites" ADD CONSTRAINT "customer_product_favourites_customer_user_id_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_product_favourites" ADD CONSTRAINT "customer_product_favourites_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;