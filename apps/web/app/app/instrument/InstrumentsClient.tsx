"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { FOREX_PAIRS } from "@tradevantage/shared";
import { cn } from "@/lib/cn";
import { useAtrData } from "@/features/atr/hooks/useAtrData";
import { useRsiTableData } from "@/features/heatmap/hooks/useRsiData";
import { instrumentHref } from "@/features/atr/components/FilterControls";
import { fmtPrice, dayChange } from "@/features/dashboard/components/PriceStrip";
import { useNow } from "@/features/dashboard/hooks/useLive";
import { AssetLogo } from "@/features/instrument/components/AssetLogo";
import { liveAtr } from "@/features/instrument/lib/desk";
import { eventsFor, pairCurrencies, readConditions, type Level } from "@/features/instrument/lib/conditions";
import type { CalendarEvent } from "@/features/calendar/types";
import type { AtrScannerData } from "@/features/atr/types";
import type { RsiTableData } from "@/features/heatmap/types";

const GROUPS = [
  ["major", "Majors"],
  ["cross", "Crosses"],
  ["commodity", "Commodities"],
  ["index", "Indices"],
] as const;

const VERDICT: Record<Level, { t: string; dot: string; text: string }> = {
  clear: { t: "Clear", dot: "bg-up", text: "text-up" },
  caution: { t: "Trade smaller", dot: "bg-brand", text: "text-brand" },
  wait: { t: "Stand aside", dot: "bg-down", text: "text-down" },
};

/** Every instrument as a card: price, today's change, range used, daily RSI and the timing read. */
export default function InstrumentsClient({
  events,
  initialAtr,
  initialRsi,
}: {
  events: CalendarEvent[];
  initialAtr: AtrScannerData | null;
  initialRsi: RsiTableData | null;
}) {
  const { data: atr, loading } = useAtrData(initialAtr);
  const { data: rsi } = useRsiTableData(initialRsi);
  const now = useNow(60_000);
  const [group, setGroup] = useState<string>("all");
  const [clearOnly, setClearOnly] = useState(false);

  const cards = useMemo(
    () =>
      FOREX_PAIRS.map((p) => {
        const row = atr?.pairs.find((x) => x.symbol === p.symbol);
        const a = row ? liveAtr(row, row.price) : null;
        const r = rsi?.pairs.find((x) => x.symbol === p.symbol)?.rsi1d ?? null;
        const read = readConditions({ now, events: eventsFor(events, pairCurrencies(p.symbol, p.group)), usedPct: a?.exhaustionPct ?? null, rsi1d: r });
        return { p, a, r, read };
      }),
    [atr, rsi, events, now],
  );

  const shown = cards.filter((c) => (group === "all" || c.p.group === group) && (!clearOnly || c.read.level === "clear"));
  const counts = { clear: 0, caution: 0, wait: 0 } as Record<Level, number>;
  for (const c of cards) if (c.a) counts[c.read.level]++;

  return (
    <div className="space-y-4 px-4 pb-10 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        {[["all", "All"] as const, ...GROUPS].map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={group === k}
            onClick={() => setGroup(k)}
            className={cn(
              "h-9 rounded-full px-4 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand",
              group === k ? "bg-white text-black" : "bg-white/[0.06] text-white/70 hover:text-white",
            )}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={clearOnly}
          onClick={() => setClearOnly((v) => !v)}
          className={cn(
            "ml-auto flex h-9 items-center gap-2 rounded-full px-4 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand",
            clearOnly ? "bg-up/15 text-up" : "bg-white/[0.06] text-white/70 hover:text-white",
          )}
        >
          <span className="h-2 w-2 rounded-full bg-up" />
          Clear now only · {counts.clear}
        </button>
      </div>

      {loading && !atr ? (
        <p className="py-10 text-center text-[14px] text-white/40">Loading instruments…</p>
      ) : shown.length === 0 ? (
        <p className="py-10 text-center text-[14px] text-white/40">Nothing clear to trade right now.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {shown.map(({ p, a, r, read }) => {
            const change = a ? dayChange(a) : null;
            const v = VERDICT[read.level];
            const why = read.checks.find((c) => c.level === read.level && read.level !== "clear");
            const used = a?.exhaustionPct ?? null;
            return (
              <li key={p.symbol}>
                <Link
                  href={instrumentHref(p.symbol)}
                  className="block h-full rounded-2xl bg-panel p-4 transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand"
                >
                  <div className="flex items-center gap-3">
                    <AssetLogo symbol={p.symbol} size={30} />
                    <div className="min-w-0 flex-1">
                      <p className="font-num text-[17px] font-semibold leading-5 text-white">{p.symbol.replace("/", "")}</p>
                      <p className="truncate text-[12px] text-white/40">{p.label}</p>
                    </div>
                    {a && (
                      <span className={cn("flex shrink-0 items-center gap-1.5 text-[12px] font-semibold", v.text)}>
                        <span className={cn("h-2 w-2 rounded-full", v.dot)} />
                        {v.t}
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex items-baseline justify-between gap-2">
                    <span className="font-num text-[24px] font-semibold leading-7 text-white">{a?.price != null ? fmtPrice(a.price) : "—"}</span>
                    {change !== null && (
                      <span className={cn("font-num text-[14px] font-semibold", change >= 0 ? "text-up" : "text-down")}>
                        {change >= 0 ? "+" : ""}
                        {change.toFixed(2)}%
                      </span>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-[1fr_auto] items-center gap-3">
                    <div>
                      <div className="flex justify-between text-[11px] text-white/40">
                        <span>Range used</span>
                        <span className="font-num text-white/70">{used === null ? "—" : `${Math.round(used)}%`}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className={cn("h-full rounded-full", used !== null && used >= 100 ? "bg-down" : used !== null && used >= 70 ? "bg-brand" : "bg-white/50")}
                          style={{ width: `${Math.min(100, used ?? 0)}%` }}
                        />
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-white/40">RSI 1d</p>
                      <p className={cn("font-num text-[15px] font-semibold leading-5", r === null ? "text-white/30" : r <= 30 ? "text-up" : r >= 70 ? "text-down" : "text-white")}>
                        {r === null ? "—" : r.toFixed(0)}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 truncate text-[12px] text-white/40">{a ? (why ? why.detail : "No event, room in range") : "No live read"}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
