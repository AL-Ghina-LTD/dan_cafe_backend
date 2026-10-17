-- STOCK V1: numeric sellable quantity per branch_products row

CREATE TABLE "branch_product_stock" (
    "id" UUID NOT NULL,
    "branch_product_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "branch_product_stock_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "branch_product_stock_quantity_non_negative" CHECK ("quantity" >= 0)
);

CREATE UNIQUE INDEX "branch_product_stock_branch_product_id_key" ON "branch_product_stock"("branch_product_id");
CREATE INDEX "branch_product_stock_branch_product_id_idx" ON "branch_product_stock"("branch_product_id");

ALTER TABLE "branch_product_stock" ADD CONSTRAINT "branch_product_stock_branch_product_id_fkey" FOREIGN KEY ("branch_product_id") REFERENCES "branch_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Safe default: existing offerings start at zero (not orderable until staff sets quantity)
INSERT INTO "branch_product_stock" ("id", "branch_product_id", "quantity", "updated_at")
SELECT gen_random_uuid(), bp."id", 0, CURRENT_TIMESTAMP
FROM "branch_products" bp
WHERE NOT EXISTS (
    SELECT 1 FROM "branch_product_stock" s WHERE s."branch_product_id" = bp."id"
);
