import type { Metadata } from "next";
import { getBtcCycle } from "@/features/btc/queries";
import { ViewRail } from "@/features/btc/components/ViewCards";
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
    <div className="gap-6 px-4 pb-10 sm:px-6 lg:flex lg:items-start">
      <div className="mb-4 lg:mb-0 lg:w-52 lg:shrink-0 lg:self-stretch"><ViewRail s={s} view={view} /></div>
      <div className="min-w-0 flex-1 space-y-4">
      <div className="flex justify-end">
        <span className="rounded-full border border-white/[0.12] px-3 py-1 text-[12px] font-medium text-white/55">
          BTC {usd(s.price.spot ?? s.price.close, 2)} · close {usd(s.price.close, 2)} on {s.dataDay}
        </span>
      </div>

      {/* key=view replays the entrance animation when the tab changes */}
      <div key={view} className="btc-stagger grid gap-4 lg:grid-cols-12">
        {view === "state" && (
          <>
            <Col span={7}><PostureCard s={s} /></Col>
            <Col span={5}><RiskCard s={s} /></Col>
            <Col span={12}><CostMap s={s} /></Col>
            <Col span={5}><Scorecard s={s} /></Col>
            <Col span={7} stack><ChecksCard s={s} /><WarningsCard s={s} /></Col>
            <Col span={6}><RangeCard s={s} /></Col>
            <Col span={6}><ClocksCard s={s} /></Col>
          </>
        )}

        {view === "cycle" && (
          <>
            <Col span={7}><ProximityCard s={s} /></Col>
            <Col span={5}><PositionCard s={s} /></Col>
            <Col span={6}><DeepCard s={s} /></Col>
            <Col span={6}><TopCard s={s} /></Col>
            <Col span={12}><RiskHistoryCard s={s} /></Col>
          </>
        )}

        {view === "action" && (
          <>
            <Col span={5}><PlanCard s={s} /></Col>
            <Col span={7}><RoutesCard s={s} /></Col>
            <Col span={12}><LevelsChart s={s} /></Col>
            <Col span={7}><TimingCard s={s} /></Col>
            <Col span={5}><RangeCard s={s} /></Col>
          </>
        )}

        {view === "evidence" && (
          <>
            <Col span={7}><EvidenceCard s={s} /></Col>
            <Col span={5} stack><ThermometerCard s={s} /><LongRunCard s={s} /></Col>
          </>
        )}

        {view === "money" && <Col span={12}><MoneyCard s={s} /></Col>}

        {view === "macro" && <Col span={12}><MacroCard s={s} /></Col>}

        <Col span={12}><SourcesCard s={s} /></Col>
      </div>
      </div>
    </div>
  );
}

const SPAN = { 5: "lg:col-span-5", 6: "lg:col-span-6", 7: "lg:col-span-7", 12: "lg:col-span-12" } as const;

/** Grid cell; panels fill its height. `stack` puts several panels in one column. */
function Col({ span, stack, children }: { span: keyof typeof SPAN; stack?: boolean; children: React.ReactNode }) {
  return <div className={`${SPAN[span]} min-w-0 ${stack ? "flex flex-col gap-4 [&>section]:flex-1" : "[&>section]:h-full"}`}>{children}</div>;
}
