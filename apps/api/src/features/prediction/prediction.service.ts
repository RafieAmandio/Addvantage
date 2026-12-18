import { memo } from "@/core/utils/memo.js";
import { z } from "zod";
import { predictionRepository } from "./prediction.repository.js";

// Polymarket retired clob.polymarket.com/prices-history (HTTP 410) in favour of this one.
const HISTORY_URL = "https://data-api.polymarket.com/v2/prices-history";
const UA = "TradeVantage/1.0";

const PriceHistoryResponseSchema = z.object({
  data: z.array(z.object({ timestamp: z.number(), price: z.number() })).default([]),
});

// Home page asks for every market's history on each load: cache per token for 10 minutes.
const HISTORY_TTL_MS = 10 * 60_000;
const historyCache = new Map<string, { at: number; value: { history: { t: number; p: number }[] } }>();

interface HistoryOpts {
  tokenId: string;
  interval: "1d" | "1w" | "1m" | "max";
  fidelity: number;
}

interface Outcome {
  label: string;
  probability: number;
  odds: number;
  tokenId: string | null;
  weekChange: number | null;
}

async function buildList() {
  const tracked = await predictionRepository.listTrackedWithLatestSnapshot();

  const activeIds = tracked.filter((t) => t.eventId).map((t) => t.id);
  if (activeIds.length === 0) return [];

  const weekSnapshots = await predictionRepository.listWeekSnapshots(activeIds);

  const weekRangeByTracked = new Map<string, { min: number; max: number }>();
  for (const snap of weekSnapshots) {
    const snapOutcomes = snap.outcomes as unknown as Outcome[];
    const topProb = snapOutcomes[0]?.probability ?? 0;
    const existing = weekRangeByTracked.get(snap.trackedId);
    if (existing) {
      if (topProb < existing.min) existing.min = topProb;
      if (topProb > existing.max) existing.max = topProb;
    } else {
      weekRangeByTracked.set(snap.trackedId, { min: topProb, max: topProb });
    }
  }

  const results = [];

  for (const t of tracked) {
    if (!t.eventId) continue;
    const latest = t.snapshots[0];
    if (!latest) continue;

    const outcomes = (latest.outcomes as unknown as Outcome[]) ?? [];
    const raw = weekRangeByTracked.get(t.id);
    const weekRange = raw
      ? { min: Math.round(raw.min * 10) / 10, max: Math.round(raw.max * 10) / 10 }
      : null;

    const stale =
      Date.now() - latest.fetchedAt.getTime() > 7 * 24 * 60 * 60 * 1000;

    results.push({
      tracked: {
        id: t.id,
        category: t.category,
        label: t.label,
        eventId: t.eventId,
        eventSlug: t.eventSlug,
        eventTitle: t.eventTitle,
        sortOrder: t.sortOrder,
      },
      outcomes,
      volume: latest.volume ? Number(latest.volume) : null,
      liquidity: latest.liquidity ? Number(latest.liquidity) : null,
      marketCount: latest.marketCount,
      fetchedAt: latest.fetchedAt.toISOString(),
      weekRange,
      stale,
    });
  }

  return results;
}

export const predictionService = {
  // One latest-snapshot lookup per market plus a week of JSON snapshots: build once a minute at most.
  list() {
    return memo("predictions:list", 60_000, () => buildList());
  },

  async getHistory(opts: HistoryOpts) {
    const key = `${opts.tokenId}:${opts.interval}:${opts.fidelity}`;
    const hit = historyCache.get(key);
    if (hit && Date.now() - hit.at < HISTORY_TTL_MS) return hit.value;

    const params = new URLSearchParams({ token_id: opts.tokenId, interval: opts.interval });
    // "max" with a bucket caps at 30 days; without one the API picks a bucket that spans the whole market.
    if (opts.interval !== "max") params.set("bucketSeconds", String(opts.fidelity * 60));

    const res = await fetch(`${HISTORY_URL}?${params}`, {
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`polymarket prices-history: HTTP ${res.status}`);
    }

    const parsed = PriceHistoryResponseSchema.safeParse(await res.json());
    const value = { history: parsed.success ? parsed.data.data.map((d) => ({ t: d.timestamp, p: d.price })) : [] };
    if (historyCache.size > 500) historyCache.clear();
    historyCache.set(key, { at: Date.now(), value });
    return value;
  },
};
