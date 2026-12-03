-- CreateTable
-- Batch waitlist: emails collected before applications open, emailed once when they do.
CREATE TABLE "batch_waitlist" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "batch" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "notified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_waitlist_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "batch_waitlist_batch_email_key" ON "batch_waitlist"("batch", "email");

-- Backend-only table: RLS on, no policy (the API uses the service role).
ALTER TABLE "batch_waitlist" ENABLE ROW LEVEL SECURITY;
