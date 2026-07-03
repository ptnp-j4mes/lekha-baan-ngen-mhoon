-- CreateTable
CREATE TABLE "job_locks" (
    "id" TEXT NOT NULL,
    "lease_until" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_locks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bill_installments_status_due_date_idx" ON "bill_installments"("status", "due_date");

-- CreateIndex
CREATE INDEX "message_logs_status_idx" ON "message_logs"("status");

-- CreateIndex
CREATE INDEX "payment_submissions_org_id_review_status_created_at_idx" ON "payment_submissions"("org_id", "review_status", "created_at");
