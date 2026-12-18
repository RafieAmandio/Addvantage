import { memo } from "@/core/utils/memo.js";
import { Router } from "express";
import type { Request, Response } from "express";
import { FOREX_PAIRS, boardRow, type Candle } from "@tradevantage/shared";
import { prisma } from "@/config/database.js";
import { optionalAuth } from "@/core/middleware/auth.middleware.js";
import { tierRateLimit } from "@/core/middleware/rate-limit.middleware.js";
import type { AuthUser } from "@/core/types/request.js";
import { asyncHandler } from "@/core/utils/async-handler.js";
import { sendSuccess } from "@/core/utils/response.js";

const router = Router();

const getTier = (req: Request) => {
  const user = (req as Request & { user?: AuthUser & { tier?: string } }).user;
  return user?.tier === "vip" ? ("vip" as const) : ("free" as const);
};

const DAY = 86_400_000;

/** All pairs' candles for one interval in one query (one query per pair exhausted the connection pool). */
async function candlesBySymbol(symbols: string[], interval: "1h" | "1d", days: number): Promise<Map<string, Candle[]>> {
  const rows = await prisma.instrumentBar.findMany({
    where: { symbol: { in: symbols }, interval, ts: { gte: new Date(Date.now() - days * DAY) } },
    select: { symbol: true, ts: true, open: true, high: true, low: true, close: true },
    orderBy: { ts: "asc" },
  });
  const out = new Map<string, Candle[]>();
  for (const r of rows) {
    if (r.open === null || r.high === null || r.low === null || r.close === null) continue;
    const list = out.get(r.symbol) ?? [];
    list.push({ time: r.ts.toISOString(), open: Number(r.open), high: Number(r.high), low: Number(r.low), close: Number(r.close) });
    out.set(r.symbol, list);
  }
  return out;
}

/** Daily bias and best hourly level for every pair, from stored candles only (no live fallback). */
router.get(
  "/board",
  optionalAuth,
  tierRateLimit("api:method", getTier),
  asyncHandler(async (_req, res: Response) => {
    // Candles change hourly: build the board once a minute at most.
    const board = await memo("method:board", 60_000, async () => {
      const symbols = FOREX_PAIRS.map((p) => p.symbol);
      const [dailyBy, hourlyBy] = await Promise.all([candlesBySymbol(symbols, "1d", 200), candlesBySymbol(symbols, "1h", 14)]);
      const rows = FOREX_PAIRS.map((p) => {
        const daily = dailyBy.get(p.symbol) ?? [];
        return daily.length ? boardRow(p, daily, hourlyBy.get(p.symbol) ?? []) : null;
      });
      return { rows: rows.filter(Boolean), generatedAt: new Date().toISOString() };
    });
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=900");
    sendSuccess(res, board);
  }),
);

export { router as methodRoutes };
