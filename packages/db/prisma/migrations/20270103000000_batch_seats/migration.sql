-- AlterTable
ALTER TABLE "batch_applications" ADD COLUMN     "accepted_at" TIMESTAMPTZ(6),
ADD COLUMN     "bingx_done_at" TIMESTAMPTZ(6),
ADD COLUMN     "bingx_steps" JSONB,
ADD COLUMN     "bingx_uid" TEXT,
ADD COLUMN     "decide_at" TIMESTAMPTZ(6),
ADD COLUMN     "paid_at" TIMESTAMPTZ(6),
ADD COLUMN     "pay_by" TIMESTAMPTZ(6),
ADD COLUMN     "pay_idr" INTEGER,
ADD COLUMN     "pay_reminded" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pay_token" UUID,
ADD COLUMN     "pay_usdt" DECIMAL(10,2),
ADD COLUMN     "payment_method" TEXT,
ADD COLUMN     "receipt_path" TEXT,
ADD COLUMN     "referral_code" TEXT,
ADD COLUMN     "referral_percent" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "seat_no" INTEGER,
ADD COLUMN     "telegram_chat_id" TEXT;

-- CreateTable
CREATE TABLE "batch_transfers" (
    "tx_id" TEXT NOT NULL,
    "amount" DECIMAL(18,6) NOT NULL,
    "sent_at" TIMESTAMPTZ(6) NOT NULL,
    "application_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_transfers_pkey" PRIMARY KEY ("tx_id")
);

-- CreateTable
CREATE TABLE "batch_referral_codes" (
    "code" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "percent" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_referral_codes_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE UNIQUE INDEX "batch_applications_pay_token_key" ON "batch_applications"("pay_token");

-- CreateIndex
CREATE UNIQUE INDEX "batch_applications_pay_usdt_key" ON "batch_applications"("pay_usdt");

-- CreateIndex
CREATE UNIQUE INDEX "batch_applications_batch_seat_no_key" ON "batch_applications"("batch", "seat_no");

-- CreateIndex
CREATE UNIQUE INDEX "batch_applications_batch_bingx_uid_key" ON "batch_applications"("batch", "bingx_uid");

-- Row Level Security: service-role-only tables (no policies), like batch_applications.
ALTER TABLE "batch_transfers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "batch_referral_codes" ENABLE ROW LEVEL SECURITY;
