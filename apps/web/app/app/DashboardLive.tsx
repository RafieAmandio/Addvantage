"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { apiGet } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { useActive, useEvery } from "@/features/dashboard/hooks/useLive";
import { dbPlanToTradingPlan } from "@/features/plan/lib/adapt";
import { useAppState, isPaid } from "@/lib/state";
import { useWatchlist } from "@/features/watchlist/hooks/useWatchlist";
import { useSeenNews } from "@/features/news/hooks/useSeenNews";
import {
  collectWatchArchiveSetups,
  filterNewsByWatch,
  filterSetupsByWatch,
} from "@/features/dashboard/lib/watchlist-mentions";
import { WatchlistSection } from "@/features/dashboard/components/WatchlistSection";
import { BulletinSection } from "@/features/bulletin/components/BulletinSection";
import { PriceStrip } from "@/features/dashboard/components/PriceStrip";
import { ConsensusHero, type ConsensusMarket } from "@/features/dashboard/components/ConsensusHero";
import { PlanCard } from "@/features/dashboard/components/PlanCard";
import { RangePanel } from "@/features/dashboard/components/RangePanel";
import { NewsPanel } from "@/features/dashboard/components/NewsPanel";
import { FearGreedPanel } from "@/features/dashboard/components/FearGreedPanel";
import type { FearGreedPoint } from "@/features/dashboard/lib/fear-greed";
import type { NewsListItem } from "@/features/news/queries/news";
import type { Plan } from "@/features/plan/types";
import type { Bulletin } from "@/features/bulletin/types";
import type { AtrScannerData } from "@/features/atr/types";
import type { MacroData } from "@/features/macro/types";

/** A panel slot that holds its entrance and loops until it scrolls into view, and pauses them on a hidden tab. */
export function Live({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useActive<HTMLDivElement>();
  return (
    <div ref={ref} className={cn("flex min-w-0 flex-col", className)}>
      {children}
    </div>
  );
}

/** Placeholder with the panel's surface and rough height while its data loads. */
export function Skeleton({ h, className }: { h: number; className?: string }) {
  return <div aria-hidden className={cn("surface motion-safe:animate-pulse rounded-2xl bg-panel", className)} style={{ minHeight: h }} />;
}

// Prices refresh in place every minute (not a page refresh); every panel that shows prices reads the same copy.
const AtrLive = createContext<AtrScannerData | null>(null);

export function AtrProvider({ children }: { children: React.ReactNode }) {
  const [atr, setAtr] = useState<AtrScannerData | null>(null);
  useEvery(60_000, () => {
    apiGet<AtrScannerData>("/atr/scanner")
      .then((d) => d?.pairs?.length && setAtr(d))
      .catch(() => {});
  });
  return <AtrLive.Provider value={atr}>{children}</AtrLive.Provider>;
}

/** The latest polled prices, or the server's first copy until the first poll lands. */
const useAtr = (initial: AtrScannerData) => useContext(AtrLive) ?? initial;

export function LivePriceStrip({ initial }: { initial: AtrScannerData }) {
  const atr = useAtr(initial);
  return <PriceStrip pairs={atr.pairs} updatedAt={atr.updatedAt} />;
}

export function LiveConsensus({ markets, macro, initial }: { markets: ConsensusMarket[]; macro: MacroData; initial: AtrScannerData }) {
  const atr = useAtr(initial);
  return <ConsensusHero markets={markets} macro={macro} pairs={atr.pairs} />;
}

export function LiveRange({ initial }: { initial: AtrScannerData }) {
  const atr = useAtr(initial);
  return <RangePanel pairs={atr.pairs} />;
}

export function PlanSlot({ plans }: { plans: Plan[] }) {
  const { tier } = useAppState();
  const plan = useMemo(() => (plans[0] ? dbPlanToTradingPlan(plans[0]) : null), [plans]);
  return <PlanCard plan={plan} paid={isPaid(tier)} />;
}

/** Bulletin (VIP) above news. News runs longer when there is no bulletin so the left column keeps pace with the right. */
export function NewsColumn({ bulletins, news }: { bulletins: Bulletin[]; news: NewsListItem[] }) {
  const { ids: seenNewsIds, hydrated: seenHydrated } = useSeenNews();
  return (
    <>
      {bulletins.length > 0 && (
        <Live>
          <BulletinSection bulletins={bulletins} />
        </Live>
      )}
      <Live className="flex-1">
        <NewsPanel
          news={news}
          seen={seenHydrated ? new Set(seenNewsIds) : new Set()}
          limit={bulletins.length > 0 ? 10 : 14}
          className="flex-1"
        />
      </Live>
    </>
  );
}

export function LiveWatchlist({ initial, news, plans }: { initial: AtrScannerData; news: NewsListItem[]; plans: Plan[] }) {
  const atr = useAtr(initial);
  const { tickers, hydrated: watchHydrated } = useWatchlist();
  const allTradingPlans = useMemo(() => plans.map(dbPlanToTradingPlan), [plans]);
  const plan = allTradingPlans[0] ?? null;
  const watchNewsMentions = useMemo(
    () => (watchHydrated ? filterNewsByWatch(news, tickers) : []),
    [watchHydrated, news, tickers],
  );
  const watchSetupMentions = useMemo(
    () => (watchHydrated && plan ? filterSetupsByWatch(plan.setups, tickers) : []),
    [watchHydrated, plan, tickers],
  );
  const watchArchiveSetups = useMemo(
    () => (watchHydrated ? collectWatchArchiveSetups(allTradingPlans, tickers, plan?.id ?? "") : []),
    [watchHydrated, allTradingPlans, tickers, plan?.id],
  );
  return (
    <WatchlistSection
      tickers={tickers}
      pairs={atr.pairs}
      watchHydrated={watchHydrated}
      watchNewsMentions={watchNewsMentions}
      watchSetupMentions={watchSetupMentions}
      watchArchiveSetups={watchArchiveSetups}
      planId={plan?.id ?? null}
    />
  );
}

/** Rendered from the client: its animated number takes a formatter function. */
export function FearGreedSlot({ points }: { points: FearGreedPoint[] }) {
  return <FearGreedPanel points={points} />;
}
