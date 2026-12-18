import type { Metadata } from "next";
import { listApprovedNews } from "@/features/news/queries/news";
import { listPublishedPlans } from "@/features/plan/queries/plans";
import { getPredictionHistory, listPredictions } from "@/features/predictions/queries/predictions";
import { listBulletins } from "@/features/bulletin/queries/bulletins";
import { listTimelineEvents } from "@/features/timeline/queries/timeline";
import { timelineEventToCalendarEvent } from "@/features/calendar/lib/fromTimeline";
import { getMacro } from "@/features/macro/queries";
import { getFearGreed } from "@/features/dashboard/lib/fear-greed";
import { apiGet } from "@/lib/api/client-server";
import { getProfile } from "@/lib/auth/session";
import type { AtrScannerData } from "@/features/atr/types";
import type { PriceHistoryPoint } from "@/features/predictions/types";
import type { ConsensusMarket } from "@/features/dashboard/components/ConsensusHero";
import { Suspense } from "react";
import { dbPlanToTradingPlan } from "@/features/plan/lib/adapt";
import { CalendarPanel } from "@/features/dashboard/components/CalendarPanel";
import { DashboardClient } from "./DashboardClient";
import { FearGreedSlot, LiveConsensus, LivePriceStrip, LiveRange, LiveWatchlist, NewsColumn, PlanSlot, Skeleton } from "./DashboardLive";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Thin history to about 300 points for a 1000px chart; keep the last point exact. */
function thin(points: PriceHistoryPoint[]) {
  const step = Math.max(1, Math.floor(points.length / 300));
  return points.filter((_, i) => i % step === 0 || i === points.length - 1);
}

/** Prediction cards plus the price history of each card's top two outcomes. */
async function loadConsensus(): Promise<ConsensusMarket[]> {
  const predictions = await listPredictions().catch((err) => {
    console.error("[predictions] query failed:", err);
    return [];
  });
  // Live markets first; history for the top two outcomes of each.
  const ordered = [...predictions].sort((a, b) => Number(a.stale) - Number(b.stale));
  return Promise.all(
    ordered.map(async (card) => ({
      card,
      series: await Promise.all(
        card.outcomes
          .slice(0, 2)
          .filter((o) => o.tokenId)
          .map(async (o) => ({ label: o.label, points: thin(await getPredictionHistory(o.tokenId!)) })),
      ),
    })),
  );
}

/** Awaits one section's data on the server; its Suspense boundary shows a placeholder meanwhile. */
async function Section<T>({ data, render }: { data: Promise<T>; render: (v: T) => React.ReactNode }) {
  return <>{render(await data)}</>;
}

/**
 * Every section's data starts loading at once; the page frame renders immediately and each
 * panel streams in when its own data lands, instead of the whole page waiting for the slowest one.
 */
export default function HomePage() {
  const now = Date.now();
  const news = listApprovedNews();
  const plans = listPublishedPlans({ limit: 20 });
  const atr = apiGet<AtrScannerData>("/atr/scanner").catch(() => ({ updatedAt: null, pairs: [] }) as AtrScannerData);
  // Bulletin is VIP/admin-only, so non-eligible members never fetch it.
  const bulletins = getProfile().then((profile) =>
    profile && (profile.tier === "vip" || profile.isAdmin) ? listBulletins() : [],
  );
  const hero = Promise.all([loadConsensus(), getMacro(), atr]);
  const calendar = listTimelineEvents({
    kinds: ["macro"],
    from: new Date(now - 2 * 3600_000).toISOString(),
    to: new Date(now + 48 * 3600_000).toISOString(),
    limit: 200,
  })
    .catch(() => [])
    .then((events) =>
      events
        .map(timelineEventToCalendarEvent)
        .filter((e) => e.impact !== "low" && new Date(e.ts).getTime() >= now - 2 * 3600_000)
        .sort((a, b) => a.ts.localeCompare(b.ts))
        .slice(0, 6),
    );
  // Callers below each await their own promise; mark them handled so a failure only surfaces in its section.
  for (const p of [news, plans, bulletins, hero]) p.catch(() => {});

  return (
    <DashboardClient
      highImpact={
        <Suspense fallback={null}>
          <Section data={news} render={(n) => n.filter((x) => x.impact === "high").length} />
        </Suspense>
      }
      openSetups={
        <Suspense fallback={null}>
          <Section data={plans} render={(list) => (list[0] ? dbPlanToTradingPlan(list[0]).setups.length : 0)} />
        </Suspense>
      }
      strip={
        <Suspense fallback={<Skeleton h={64} />}>
          <Section data={atr} render={(a) => <LivePriceStrip initial={a} />} />
        </Suspense>
      }
      hero={
        <Suspense fallback={<Skeleton h={420} className="flex-1" />}>
          <Section data={hero} render={([markets, macro, a]) => <LiveConsensus markets={markets} macro={macro} initial={a} />} />
        </Suspense>
      }
      plan={
        <Suspense fallback={<Skeleton h={420} className="flex-1" />}>
          <Section data={plans} render={(list) => <PlanSlot plans={list} />} />
        </Suspense>
      }
      newsColumn={
        <Suspense fallback={<Skeleton h={640} className="flex-1" />}>
          <Section data={Promise.all([bulletins, news])} render={([b, n]) => <NewsColumn bulletins={b} news={n} />} />
        </Suspense>
      }
      calendar={
        <Suspense fallback={<Skeleton h={260} />}>
          <Section data={calendar} render={(events) => <CalendarPanel events={events} />} />
        </Suspense>
      }
      fearGreed={
        <Suspense fallback={<Skeleton h={220} />}>
          <Section data={getFearGreed()} render={(points) => <FearGreedSlot points={points} />} />
        </Suspense>
      }
      range={
        <Suspense fallback={<Skeleton h={260} />}>
          <Section data={atr} render={(a) => <LiveRange initial={a} />} />
        </Suspense>
      }
      watchlist={
        <Suspense fallback={null}>
          <Section data={Promise.all([atr, news, plans])} render={([a, n, p]) => <LiveWatchlist initial={a} news={n} plans={p} />} />
        </Suspense>
      }
    />
  );
}
