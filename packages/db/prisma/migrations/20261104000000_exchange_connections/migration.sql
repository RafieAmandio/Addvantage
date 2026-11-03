-- Connect BingX: read-only exchange keys (encrypted by the API) and imported trades in the journal.
-- AlterTable
ALTER TABLE "journal_trades" ADD COLUMN     "external_id" TEXT,
ADD COLUMN     "fees" DECIMAL,
ADD COLUMN     "pnl" DECIMAL,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'manual',
ALTER COLUMN "stop" DROP NOT NULL,
ALTER COLUMN "risk_pct" DROP NOT NULL;

-- CreateTable
CREATE TABLE "exchange_connections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "exchange" TEXT NOT NULL,
    "key_last4" TEXT NOT NULL,
    "api_key_enc" TEXT NOT NULL,
    "api_secret_enc" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "last_synced_at" TIMESTAMPTZ(6),
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exchange_connections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "exchange_connections_user_exchange_key" ON "exchange_connections"("user_id", "exchange");

-- CreateIndex
CREATE UNIQUE INDEX "journal_trades_user_source_external_key" ON "journal_trades"("user_id", "source", "external_id");

-- AddForeignKey
ALTER TABLE "exchange_connections" ADD CONSTRAINT "exchange_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE NO ACTION;


-- Manual trades still need a stop and a risk; only imported trades may leave them empty.
ALTER TABLE "journal_trades" ADD CONSTRAINT "journal_trades_manual_has_stop" CHECK ("source" <> 'manual' OR ("stop" IS NOT NULL AND "risk_pct" IS NOT NULL));

-- RLS: holds encrypted exchange keys; the web never queries it, the API's service-role connection bypasses RLS.
-- Enable with no policy. Required by CI db-rls-guard.
ALTER TABLE "exchange_connections" ENABLE ROW LEVEL SECURITY;
