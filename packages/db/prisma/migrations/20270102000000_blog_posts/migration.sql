-- CreateTable
CREATE TABLE "blog_posts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "subtitle" TEXT NOT NULL DEFAULT '',
    "cover_url" TEXT,
    "cover_chart" JSONB,
    "author" TEXT NOT NULL DEFAULT 'TradeVantage',
    "body" JSONB NOT NULL,
    "reading_minutes" INTEGER NOT NULL DEFAULT 1,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blog_posts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "blog_posts_slug_key" ON "blog_posts"("slug");

-- CreateIndex
CREATE INDEX "blog_posts_published_idx" ON "blog_posts"("published", "published_at" DESC);

-- Row Level Security: service-role-only table (no policies). Drafts live here too, so the
-- published filter in the API is the gate. Required by CI db-rls-guard.
ALTER TABLE "blog_posts" ENABLE ROW LEVEL SECURITY;
