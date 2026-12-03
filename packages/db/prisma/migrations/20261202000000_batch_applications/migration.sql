-- CreateTable
-- Batch applications: merit-based intake, one row per email per batch.
CREATE TABLE "batch_applications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "batch" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "answers" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "review_note" TEXT,
    "reviewed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_applications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "batch_applications_batch_email_key" ON "batch_applications"("batch", "email");

-- CreateIndex
CREATE INDEX "batch_applications_status_idx" ON "batch_applications"("status");

-- CreateIndex
CREATE INDEX "batch_applications_created_at_idx" ON "batch_applications"("created_at" DESC);

-- Backend-only table: RLS on, no policy (the API uses the service role).
ALTER TABLE "batch_applications" ENABLE ROW LEVEL SECURITY;
