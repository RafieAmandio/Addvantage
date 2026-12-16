"use client";

import { useMemo } from "react";
import { cn } from "@/lib/cn";
import type { Bar } from "@/features/chart/components/PriceChart";
import { rsiDivergences, type DivergenceKind } from "@/features/instrument/lib/indicators";
import { DIV_STYLE } from "./InstrumentChart";

const KINDS: DivergenceKind[] = ["bullish", "bearish", "hidden-bullish", "hidden-bearish"];

export type Tf = "1H" | "4H" | "12H" | "1D" | "1W";
const TFS: Tf[] = ["1H", "4H", "12H", "1D", "1W"];

/** A divergence counts as live while its second pivot is this many bars old or less. */
const FRESH = 15;

const WHY: Record<DivergenceKind, string> = {
  bullish: "Lower low in price, higher low in RSI",
  bearish: "Higher high in price, lower high in RSI",
  "hidden-bullish": "Higher low in price, lower low in RSI: uptrend continuation",
  "hidden-bearish": "Lower high in price, higher high in RSI: downtrend continuation",
};

/** Divergence filter plus the latest shown divergence on every timeframe; click one to open it on the chart. */
export function DivergenceStrip({ byTf, active, onPick, show, onShow }: { byTf: Record<Tf, Bar[]>; active: Tf; onPick: (t: Tf) => void; show: DivergenceKind[]; onShow: (k: DivergenceKind[]) => void }) {
  const rows = useMemo(
    () =>
      TFS.map((tf) => {
        const bars = byTf[tf];
        const d = rsiDivergences(bars).filter((x) => show.includes(x.kind)).at(-1);
        const ago = d ? bars.length - 1 - d.to.i : null;
        return { tf, d: d && ago! <= FRESH ? d : null, ago };
      }),
    [byTf, show],
  );

  return (
    <div className="mt-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-white/40">RSI divergence</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Divergence types">
          {KINDS.map((k) => {
            const on = show.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => onShow(on ? show.filter((x) => x !== k) : [...show, k])}
                className={cn("h-7 rounded-full px-3 text-[12px] font-medium ring-1 focus-visible:outline-none focus-visible:ring-brand", on ? "bg-white/[0.08] text-white ring-white/15" : "text-white/35 ring-white/[0.06] hover:text-white/60")}
              >
                <i className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: on ? DIV_STYLE[k].color : "rgba(255,255,255,.25)" }} />
                {DIV_STYLE[k].label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-5 gap-2">
        {rows.map(({ tf, d, ago }) => (
          <button
            key={tf}
            type="button"
            onClick={() => onPick(tf)}
            aria-pressed={active === tf}
            title={d ? `${WHY[d.kind]}. Confirmed 5 bars after the pivot.` : `No divergence in the last ${FRESH} bars`}
            className={cn(
              "rounded-lg px-3 py-2 text-left ring-1 focus-visible:outline-none focus-visible:ring-brand",
              active === tf ? "bg-white/[0.06] ring-white/20" : "ring-white/[0.06] hover:bg-white/[0.03]",
            )}
          >
            <span className="block text-[12px] font-medium text-white/50">{tf}</span>
            <span className={cn("block text-[14px] font-medium", d ? (d.kind.endsWith("bullish") ? "text-[#00DD94]" : "text-[#FF454D]") : "text-white/30")}>
              {d ? DIV_STYLE[d.kind].label : "None"}
            </span>
            {d && <span className="block text-[12px] text-white/40">{ago === 0 ? "this bar" : `${ago} bars ago`}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
