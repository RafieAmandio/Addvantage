"use client";

import { cn } from "@/lib/cn";
import { Panel } from "@/components/ui/Panel";
import { fmtPrice } from "@/features/dashboard/components/PriceStrip";
import type { Level } from "@/features/instrument/lib/desk";

const pipsText = (p: number) => `${p >= 0 ? "+" : "−"}${Math.abs(p) < 10 ? Math.abs(p).toFixed(1) : Math.round(Math.abs(p))}`;

/** Price ladder: every key level above and below the current price, with distance in pips. */
export function LevelLadder({ levels, price, atrRoom }: { levels: Level[]; price: number | null; atrRoom: { up: number; down: number } | null }) {
  const above = levels.filter((l) => l.pips > 0);
  const below = levels.filter((l) => l.pips <= 0);
  const row = (l: Level, i: number) => {
    const near = Math.abs(l.pips) <= 15;
    return (
      <li key={`${l.label}-${i}`} className="grid grid-cols-[1fr_auto_56px] items-baseline gap-3 py-1.5">
        <span className={cn("truncate text-[13px]", l.label.startsWith("ATR") ? "text-brand/80" : "text-white/55")}>{l.label}</span>
        <span className="font-num text-[15px] text-white">{fmtPrice(l.price)}</span>
        <span className={cn("text-right font-num text-[13px]", near ? "font-semibold text-brand" : "text-white/40")}>{pipsText(l.pips)}</span>
      </li>
    );
  };
  return (
    <Panel title="Levels" sub="Distance from price in pips, within 15 in yellow">
      {price === null ? (
        <p className="py-4 text-[14px] text-white/40">No price yet.</p>
      ) : (
        <>
          {atrRoom && (
            <div className="mb-3 grid grid-cols-2 gap-2">
              {(
                [
                  ["Room up", atrRoom.up],
                  ["Room down", atrRoom.down],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-white/[0.03] px-3 py-2">
                  <p className="text-[11px] uppercase tracking-[0.06em] text-white/40">{k} to ATR</p>
                  <p className={cn("font-num text-[20px] font-semibold leading-6", v <= 0 ? "text-down" : "text-white")}>
                    {v <= 0 ? "Used" : `${Math.round(v)} pips`}
                  </p>
                </div>
              ))}
            </div>
          )}
          <ul className="divide-y divide-white/[0.05]">
            {above.map(row)}
            <li className="my-1 grid grid-cols-[1fr_auto_56px] items-baseline gap-3 rounded-lg bg-brand/10 px-2 py-1.5 -mx-2">
              <span className="text-[13px] font-semibold text-brand">Price</span>
              <span className="font-num text-[15px] font-semibold text-white">{fmtPrice(price)}</span>
              <span />
            </li>
            {below.map(row)}
          </ul>
        </>
      )}
    </Panel>
  );
}
