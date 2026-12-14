import type { Metadata } from "next";
import { getBtcCycle } from "@/features/btc/queries";
import { ViewCards } from "@/features/btc/components/ViewCards";
import {
  ChecksCard, ClocksCard, CostMap, DeepCard, EvidenceCard, LevelsChart, LongRunCard, MacroCard, MoneyCard, PlanCard, PositionCard,
  PostureCard, ProximityCard, RangeCard, RiskCard, RiskHistoryCard, RoutesCard, Scorecard, SourcesCard, ThermometerCard, TimingCard, TopCard,
  WarningsCard, usd,
} from "@/features/btc/components/BtcPanels";

export const metadata: Metadata = { title: "BTC Cycle" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BtcCyclePage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view = "state" } = await searchParams;
  const s = await getBtcCycle();
  if (!s) return <p className="px-6 text-[14px] text-white/40">The Bitcoin cycle read has not synced yet.</p>;

  return (
    <div className="space-y-4 px-4 pb-10 sm:px-6">
      <div className="flex justify-end">
        <span className="rounded-full border border-white/[0.12] px-3 py-1 text-[12px] font-medium text-white/55">
          BTC {usd(s.price.spot ?? s.price.close, 2)} · close {usd(s.price.close, 2)} on {s.dataDay}
        </span>
      </div>
      <ViewCards s={s} view={view} />

      {view === "state" && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <PostureCard s={s} />
            <CostMap s={s} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <RiskCard s={s} />
            <Scorecard s={s} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChecksCard s={s} />
            <WarningsCard s={s} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <RangeCard s={s} />
            <ClocksCard s={s} />
          </div>
        </>
      )}

      {view === "cycle" && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <ProximityCard s={s} />
            <PositionCard s={s} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <DeepCard s={s} />
            <TopCard s={s} />
          </div>
          <RiskHistoryCard s={s} />
        </>
      )}

      {view === "action" && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <PlanCard s={s} />
            <RoutesCard s={s} />
          </div>
          <LevelsChart s={s} />
          <div className="grid gap-4 lg:grid-cols-2">
            <TimingCard s={s} />
            <RangeCard s={s} />
          </div>
        </>
      )}

      {view === "evidence" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <EvidenceCard s={s} />
          <div className="space-y-4">
            <ThermometerCard s={s} />
            <LongRunCard s={s} />
          </div>
        </div>
      )}

      {view === "money" && <MoneyCard s={s} />}

      {view === "macro" && <MacroCard s={s} />}

      <SourcesCard s={s} />
    </div>
  );
}
