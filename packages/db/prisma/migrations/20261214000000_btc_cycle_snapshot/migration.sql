-- Bitcoin cycle desk snapshot (one row, rebuilt daily)
CREATE TABLE IF NOT EXISTS "btc_cycle_snapshot" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "data_day" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "store" JSONB NOT NULL,
    "synced_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "btc_cycle_snapshot_pkey" PRIMARY KEY ("id")
);

-- Server-only table: RLS on with no policies keeps it off the public REST API.
ALTER TABLE "btc_cycle_snapshot" ENABLE ROW LEVEL SECURITY;
