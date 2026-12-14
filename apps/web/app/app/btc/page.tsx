import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { getBtcCycle } from "@/features/btc/queries";
import {
  ChecksCard, ClocksCard, CostMap, DeepCard, EvidenceCard, LevelsChart, LongRunCard, MacroCard, MoneyCard, PlanCard, PositionCard,
  PostureCard, ProximityCard, RangeCard, RiskCard, RiskHistoryCard, RoutesCard, Scorecard, SourcesCard, ThermometerCard, TimingCard, TopCard,
  WarningsCard, usd,
} from "@/features/btc/components/BtcPanels";

export const metadata: Metadata = { title: "BTC Cycle" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

const VIEWS = [
  { key: "state", label: "State" },
  { key: "cycle", label: "Cycle" },
  { key: "action", label: "Action" },
  { key: "evidence", label: "Evidence" },
  { key: "money", label: "Money" },
  { key: "macro", label: "Macro" },
] as const;

export default async function BtcCyclePage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view = "state" } = await searchParams;
  const s = await getBtcCycle();
  if (!s) return <p className="px-6 text-[14px] text-white/40">The Bitcoin cycle read has not synced yet.</p>;

  return (
    <div className="space-y-4 px-4 pb-10 sm:px-6">
      <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium">
        {VIEWS.map((v) => (
          <Link key={v.key} href={`/app/btc?view=${v.key}`} className={cn("rounded-full px-3 py-1", view === v.key ? "bg-brand text-black" : "border border-white/[0.12] text-white/55 hover:text-white")}>
            {v.label}
          </Link>
        ))}
        <span className="ml-auto rounded-full border border-white/[0.12] px-3 py-1 text-white/55">
          BTC {usd(s.price.spot ?? s.price.close, 2)} · close {usd(s.price.close, 2)} on {s.dataDay}
        </span>
      </div>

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
