"use client";

import { useMemo } from "react";
import { cn } from "@/lib/cn";
import type { Bar } from "@/features/chart/components/PriceChart";
import { rsiDivergences } from "@/features/instrument/lib/indicators";

export type Tf = "1H" | "4H" | "12H" | "1D" | "1W";
const TFS: Tf[] = ["1H", "4H", "12H", "1D", "1W"];

/** A divergence counts as live while its second pivot is this many bars old or less. */
const FRESH = 15;

/** Latest RSI divergence on every timeframe; click one to show it on the chart. */
export function DivergenceStrip({ byTf, active, onPick }: { byTf: Record<Tf, Bar[]>; active: Tf; onPick: (t: Tf) => void }) {
  const rows = useMemo(
    () =>
      TFS.map((tf) => {
        const bars = byTf[tf];
        const d = rsiDivergences(bars).at(-1);
        const ago = d ? bars.length - 1 - d.to.i : null;
        return { tf, d: d && ago! <= FRESH ? d : null, ago };
      }),
    [byTf],
  );

  return (
    <div className="mt-3">
      <p className="mb-2 text-[12px] text-white/40">RSI divergence</p>
      <div className="grid grid-cols-5 gap-2">
        {rows.map(({ tf, d, ago }) => (
          <button
            key={tf}
            type="button"
            onClick={() => onPick(tf)}
            aria-pressed={active === tf}
            title={d ? `${d.kind === "bullish" ? "Lower low in price, higher low in RSI" : "Higher high in price, lower high in RSI"}. Confirmed 5 bars after the pivot.` : `No divergence in the last ${FRESH} bars`}
            className={cn(
              "rounded-lg px-3 py-2 text-left ring-1 focus-visible:outline-none focus-visible:ring-brand",
              active === tf ? "bg-white/[0.06] ring-white/20" : "ring-white/[0.06] hover:bg-white/[0.03]",
            )}
          >
            <span className="block text-[12px] font-medium text-white/50">{tf}</span>
            <span className={cn("block text-[14px] font-medium", d ? (d.kind === "bullish" ? "text-[#00DD94]" : "text-[#FF454D]") : "text-white/30")}>
              {d ? (d.kind === "bullish" ? "Bullish" : "Bearish") : "None"}
            </span>
            {d && <span className="block text-[12px] text-white/40">{ago === 0 ? "this bar" : `${ago} bars ago`}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
