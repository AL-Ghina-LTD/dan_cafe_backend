-- AUTH-6: staff_branch_assignments (many-to-many user ? branch)

CREATE TABLE "staff_branch_assignments" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "staff_branch_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "staff_branch_assignments_user_id_branch_id_key" ON "staff_branch_assignments"("user_id", "branch_id");

CREATE INDEX "staff_branch_assignments_user_id_idx" ON "staff_branch_assignments"("user_id");

CREATE INDEX "staff_branch_assignments_branch_id_idx" ON "staff_branch_assignments"("branch_id");

ALTER TABLE "staff_branch_assignments" ADD CONSTRAINT "staff_branch_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "staff_branch_assignments" ADD CONSTRAINT "staff_branch_assignments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
