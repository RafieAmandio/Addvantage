"use client";

import { useMemo, useState } from "react";
import { isMockMode } from "@/lib/config/public";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { useAppState, isPaid } from "@/lib/state";
import { Panel, PanelLink } from "@/components/ui/Panel";
import { NewsPanel } from "@/features/dashboard/components/NewsPanel";
import { fmtPrice, dayChange } from "@/features/dashboard/components/PriceStrip";
import { InstrumentChart, type ChartLevel, type ChartPin } from "@/features/instrument/components/InstrumentChart";
import { AtrGauge, NewsPulse, SESSIONS, openAt, newsPulse } from "@/features/instrument/components/DotMatrix";
import { PairRatesPanel } from "@/features/macro/components/MacroPanels";
import type { Ccy, MacroData } from "@/features/macro/types";
import { ConditionRead } from "@/features/instrument/components/ConditionRead";
import { DailyCondition } from "@/features/instrument/components/DailyCondition";
import { AssetLogo } from "@/features/instrument/components/AssetLogo";
import { EventTimeline } from "@/features/instrument/components/EventTimeline";
import { LevelLadder } from "@/features/instrument/components/LevelLadder";
import { SizeCalculator } from "@/features/instrument/components/SizeCalculator";
import { atrPercentile, keyLevels, liveAtr, pipSize, toHours, toWeekly, trend, type Trend } from "@/features/instrument/lib/desk";
import { DivergenceStrip, type Tf } from "@/features/instrument/components/DivergenceStrip";
import type { DivergenceKind } from "@/features/instrument/lib/indicators";
import { ATR_PERIOD } from "@tradevantage/shared";
import { useNow } from "@/features/dashboard/hooks/useLive";
import { useSeenNews } from "@/features/news/hooks/useSeenNews";
import type { AtrPair } from "@/features/atr/types";
import type { Bulletin } from "@/features/bulletin/types";
import type { CalendarEvent } from "@/features/calendar/types";
import type { Bar } from "@/features/chart/components/PriceChart";
import type { NewsListItem } from "@/features/news/queries/news";
import type { TradingPlan, TradingSetup } from "@/features/plan/types";

export interface RsiDetail {
  symbol: string;
  label: string;
  group: string;
  price: number | null;
  intervals: Record<string, { rsi: number; zone: string; ts: string }>;
}

type Setup = TradingSetup & { planDate: string; horizon: TradingPlan["horizon"] };

const num = (s: string | undefined) => {
  const n = Number.parseFloat((s ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

const TREND: Record<Trend, { t: string; c: string }> = {
  up: { t: "▲ Up", c: "text-up" },
  down: { t: "▼ Down", c: "text-down" },
  mixed: { t: "◆ Mixed", c: "text-white/55" },
};

const Eyebrow = ({ children }: { children: React.ReactNode }) => (
  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-white/40">{children}</p>
);

export default function InstrumentClient({
  symbol,
  label,
  group,
  rsi,
  atr: atrRow,
  hourly,
  daily,
  news,
  setups,
  bulletin,
  calendar,
  recent,
  macro,
  legs,
}: {
  symbol: string;
  label: string;
  group: string;
  rsi: RsiDetail | null;
  atr: (AtrPair & { label: string }) | null;
  hourly: Bar[];
  daily: Bar[];
  news: NewsListItem[];
  setups: Setup[];
  bulletin: Bulletin | null;
  calendar: CalendarEvent[];
  recent: CalendarEvent[];
  macro: MacroData;
  legs: Ccy[];
}) {
  const { tier } = useAppState();
  const paid = isPaid(tier);
  const { ids: seenIds, hydrated } = useSeenNews();
  const [tf, setTf] = useState<Tf>("4H");
  const [divShow, setDivShow] = useState<DivergenceKind[]>(["bullish", "bearish"]);
  const now = useNow(60_000);

  const last = hourly.at(-1)?.close ?? atrRow?.price ?? rsi?.price ?? null;
  const atr = useMemo(() => (atrRow ? liveAtr(atrRow, last) : null), [atrRow, last]);
  const change = atr ? dayChange(atr) : null;
  const prev = daily.at(-2);
  const top = setups[0];

  const levels: ChartLevel[] = useMemo(() => {
    const out: ChartLevel[] = [];
    if (atr) out.push({ price: atr.upperLevel, label: "ATR top", kind: "atr" }, { price: atr.lowerLevel, label: "ATR floor", kind: "atr" });
    if (prev) out.push({ price: prev.high, label: "PDH", kind: "prev" }, { price: prev.low, label: "PDL", kind: "prev" });
    // A stale plan far from price would squash the candles, so draw plan levels within 3 ATR only.
    const near = (p: number) => !atr || last === null || Math.abs(p - last) <= 3 * atr.atr;
    if (paid && top) {
      const e = num(top.entry);
      const s = num(top.stop);
      const t = num(top.targets[0]);
      if (e !== null && near(e)) out.push({ price: e, label: "Entry", kind: "plan" });
      if (s !== null && near(s)) out.push({ price: s, label: "Stop", kind: "stop" });
      if (t !== null && near(t)) out.push({ price: t, label: "T1", kind: "target" });
    }
    return out;
  }, [atr, prev, paid, top, last]);

  const byTf = useMemo<Record<Tf, Bar[]>>(
    () => ({ "1H": hourly, "4H": toHours(hourly, 4), "12H": toHours(hourly, 12), "1D": daily, "1W": toWeekly(daily) }),
    [hourly, daily],
  );
  const bars = byTf[tf];
  const pins: ChartPin[] = useMemo(() => {
    const end = bars.at(-1)?.time ?? "";
    return [
      ...news.map((n) => ({ time: n.publishedAt ?? n.fetchedAt, kind: "news" as const, bias: n.bias as ChartPin["bias"] })),
      ...calendar.map((e) => ({ time: e.ts, kind: "macro" as const })),
    ].filter((p) => p.time <= end);
  }, [bars, news, calendar]);

  const days = useMemo(() => newsPulse(news), [news]);
  const ladder = useMemo(
    () =>
      last === null
        ? []
        : keyLevels({
            symbol,
            price: last,
            daily,
            // The ATR row and the last candle can disagree by a tick; today's range always holds price.
            today: atr ? { high: Math.max(atr.dailyHigh, last), low: Math.min(atr.dailyLow, last) } : undefined,
            atr: atr ? { upper: atr.upperLevel, lower: atr.lowerLevel } : undefined,
          }),
    [symbol, last, daily, atr],
  );
  const pip = pipSize(symbol);
  const atrRoom = atr && last !== null ? { up: (atr.upperLevel - last) / pip, down: (last - atr.lowerLevel) / pip } : null;
  const tr = useMemo(() => trend(daily), [daily]);
  const volPct = useMemo(() => atrPercentile(daily, ATR_PERIOD), [daily]);
  const upcoming = calendar.filter((e) => Date.parse(e.ts) > now);
  const h = new Date(now).getUTCHours();
  const sessions = SESSIONS.filter((x) => openAt(x, h)).map((x) => x.name);
  const r = (k: string) => rsi?.intervals[k]?.rsi;
  const planE = levels.find((l) => l.kind === "plan")?.price ?? null;
  const planS = levels.find((l) => l.kind === "stop")?.price ?? null;

  return (
    <div className="space-y-4 px-4 pb-10 sm:px-6">
      {/* Header: who, where price is, which way the bigger picture leans, and today's range use. */}
      <section className="grid gap-4 rounded-2xl bg-panel p-5 sm:p-6 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          <Link href="/app/instrument" className="font-mono text-[11px] uppercase tracking-[0.08em] text-white/40 hover:text-white/70">
            {group} <span className="text-white/20">/</span> {label}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <AssetLogo symbol={symbol} size={40} />
            <h1 className="font-num text-[48px] font-semibold leading-[48px] tracking-[-0.01em] text-white">{symbol}</h1>
            {last !== null && <span className="font-num text-[32px] font-semibold leading-9 text-white/90">{fmtPrice(last)}</span>}
            {change !== null && (
              <span className={cn("text-[15px] font-semibold", change >= 0 ? "text-up" : "text-down")}>
                {change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(2)}% today
              </span>
            )}
          </div>
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
            {(
              [
                ["Daily trend", tr.daily],
                ["Weekly trend", tr.weekly],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex gap-2">
                <dt className="text-white/40">{k}</dt>
                <dd className={cn("font-semibold", v ? TREND[v].c : "text-white/30")}>{v ? TREND[v].t : "—"}</dd>
              </div>
            ))}
            <div className="flex gap-2">
              <dt className="text-white/40">Open now</dt>
              <dd className="font-semibold text-white" suppressHydrationWarning>{sessions.length ? sessions.join(" + ") : "No major session"}</dd>
            </div>
          </dl>
          {bulletin?.whatToWatch && paid && <p className="mt-3 max-w-2xl text-[15px] leading-[22px] text-white/70">{bulletin.whatToWatch}</p>}
        </div>

        {atr ? (
          <div className="min-w-0 self-end">
            <div className="flex items-baseline justify-between">
              <Eyebrow>Daily range used</Eyebrow>
              <span className={cn("font-num text-[28px] font-semibold leading-7", atr.exhaustionPct >= 100 ? "text-down" : "text-brand")}>
                {Math.round(atr.exhaustionPct)}%
              </span>
            </div>
            <div className="mt-2">
              <AtrGauge usedPct={atr.exhaustionPct} />
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[11px] text-white/30">
              <span>0</span>
              <span className="text-white/55">100% ATR {fmtPrice(atr.atr)}</span>
              <span>150</span>
            </div>
          </div>
        ) : (
          <p className="self-end text-[13px] text-white/40">No ATR read for this instrument.</p>
        )}
      </section>

      <ConditionRead events={calendar} usedPct={atr?.exhaustionPct ?? null} rsi1d={r("1d") ?? null} />

      {/* Where am I: chart and the level ladder side by side. */}
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <Panel
          title="Price"
          sub={
            <span className="flex flex-wrap gap-x-3">
              <span><i className="mr-1 inline-block h-px w-3 border-t border-dashed border-brand align-middle" />ATR band</span>
              <span><i className="mr-1 inline-block h-px w-3 border-t border-dotted border-white/60 align-middle" />Prev day</span>
              {paid && top && <span><i className="mr-1 inline-block h-px w-3 bg-brand align-middle" />Plan</span>}
              <span><i className="mr-1 inline-block h-1.5 w-1.5 bg-white/70 align-middle" />News</span>
              <span><i className="mr-1 inline-block h-1.5 w-1.5 bg-brand align-middle" />Event</span>
            </span>
          }
          action={
            <div className="flex gap-4 text-[13px]" role="group" aria-label="Timeframe">
              {(["1H", "4H", "12H", "1D", "1W"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tf === t}
                  onClick={() => setTf(t)}
                  className={cn("font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand", tf === t ? "text-white" : "text-white/30 hover:text-white/60")}
                >
                  {t}
                </button>
              ))}
            </div>
          }
        >
          <InstrumentChart bars={bars} levels={levels} pins={pins} height={560} show={divShow} />
          <DivergenceStrip byTf={byTf} active={tf} onPick={setTf} show={divShow} onShow={setDivShow} />
          {isMockMode() && ( // Chart Lab is coming soon in production
            <Link href={`/app/lab/${symbol}`} className="mt-3 inline-flex h-9 items-center rounded-full border border-white/[0.14] px-4 text-[13px] font-medium text-white hover:bg-raised">
              Open in Chart Lab
            </Link>
          )}
        </Panel>
        <LevelLadder levels={ladder} price={last} atrRoom={atrRoom} />
      </div>

      {/* When: events either side of now, and how stretched the pair is. */}
      <div className="grid gap-4 lg:grid-cols-2">
        <EventTimeline symbol={symbol} upcoming={upcoming.slice(0, 4)} past={recent.slice(0, 6)} hourly={hourly} />
        <Panel
          title="Daily condition"
          sub={
            <span className="flex flex-wrap gap-x-3">
              <span><i className="mr-1 inline-block h-0.5 w-3 bg-brand align-middle" />RSI 14</span>
              <span><i className="mr-1 inline-block h-2 w-1.5 bg-white/30 align-middle" />Range as % of ATR</span>
            </span>
          }
          action={<PanelLink href="/app/heatmap">RSI</PanelLink>}
        >
          <dl className="mb-3 grid grid-cols-4 gap-2">
            {(
              [
                ["RSI 1h", r("1h")],
                ["RSI 4h", r("4h")],
                ["RSI 1d", r("1d")],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt className="text-[11px] uppercase tracking-[0.06em] text-white/40">{k}</dt>
                <dd className={cn("font-num text-[20px] font-semibold leading-6", v == null ? "text-white/30" : v <= 30 ? "text-up" : v >= 70 ? "text-down" : "text-white")}>
                  {v == null ? "—" : v.toFixed(1)}
                </dd>
              </div>
            ))}
            <div title="Today's ATR ranked against the last year of daily ATRs">
              <dt className="text-[11px] uppercase tracking-[0.06em] text-white/40">Volatility</dt>
              <dd className="font-num text-[20px] font-semibold leading-6 text-white">
                {volPct === null ? "—" : `${volPct}th`}
                {volPct !== null && <span className="ml-1 text-[12px] font-normal text-white/40">{volPct <= 25 ? "quiet" : volPct >= 75 ? "wide" : "normal"}</span>}
              </dd>
            </div>
          </dl>
          <DailyCondition daily={daily} height={340} />
        </Panel>
      </div>

      {/* What to do: the desk's setups and the size that keeps it inside the risk rule. */}
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          <Panel title="Scenarios" sub="Desk setups on this pair from published plans" action={<PanelLink href="/app/plan">Plans</PanelLink>}>
            {setups.length === 0 ? (
              <p className="py-4 text-[14px] text-white/40">No published setup on {symbol} right now.</p>
            ) : (
              <ul className="-my-1 divide-y divide-white/[0.07]">
                {setups.slice(0, 4).map((s) => (
                  // Setup ids restart per plan (S-01 in every plan), so key by plan date too.
                  <li key={`${s.planDate}-${s.horizon}-${s.id}`} className="grid gap-3 py-3 sm:grid-cols-[120px_1fr]">
                    <div>
                      <span className={cn("text-[13px] font-semibold uppercase tracking-[0.06em]", s.direction === "long" ? "text-up" : "text-down")}>
                        {s.direction === "long" ? "▲ Long" : "▼ Short"}
                      </span>
                      <p className="text-[12px] text-white/40">
                        {s.horizon} · {s.planDate}
                      </p>
                    </div>
                    {paid ? (
                      <div className="min-w-0">
                        <dl className="grid grid-cols-3 gap-3">
                          {[
                            ["Entry", s.entry],
                            ["Stop", s.stop],
                            ["Target", s.targets.join(" / ") || "—"],
                          ].map(([k, v]) => (
                            <div key={k} className="min-w-0">
                              <dt className="text-[12px] text-white/40">{k}</dt>
                              <dd className="truncate font-num text-[22px] font-semibold leading-6 text-white">{v}</dd>
                            </div>
                          ))}
                        </dl>
                        {s.invalidation && <p className="mt-2 text-[13px] text-white/55">Invalid if {s.invalidation}</p>}
                      </div>
                    ) : (
                      <p className="self-center text-[14px] text-white/55">
                        Levels and thesis are for VIP+. <Link href="/app/subscription" className="text-brand hover:underline">Upgrade</Link>
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <SizeCalculator key={`${planE}-${planS}`} symbol={symbol} price={last} entry={planE} stop={planS} />
      </div>

      {/* Context. */}
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          <NewsPanel news={news} seen={hydrated ? new Set(seenIds) : new Set()} title={`${symbol} news`} limit={8}>
            <div className="mb-4">
              <NewsPulse days={days} />
              <div className="mt-1.5 flex justify-between font-mono text-[11px] text-white/30">
                <span>90d ago</span>
                <span className="hidden sm:inline">coverage per day, coloured by bias</span>
                <span>today</span>
              </div>
            </div>
          </NewsPanel>
        </div>
        <div className="min-w-0 space-y-4">
          <PairRatesPanel data={macro} legs={legs} />
          <Link
            href={`/app/consult?symbol=${encodeURIComponent(symbol)}`}
            className="flex items-center justify-between rounded-2xl bg-brand px-5 py-4 text-black transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span>
              <span className="block text-[15px] font-semibold">Ask the desk about {symbol}</span>
              <span className="block text-[13px] text-black/60">One-to-one consultation{paid ? "" : " · VIP+"}</span>
            </span>
            <span aria-hidden className="text-[20px]">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
