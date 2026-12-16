"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { Panel } from "@/components/ui/Panel";
import { lotSize } from "@/features/instrument/lib/desk";
import { fmtPrice } from "@/features/dashboard/components/PriceStrip";

const MAX_RISK = 2;
const KEY = "tv.sizer.balance";

/** Lot size for a USD account so the stop costs at most the chosen % (2% cap, the house rule). */
export function SizeCalculator({ symbol, price, entry: entry0, stop: stop0 }: { symbol: string; price: number | null; entry?: number | null; stop?: number | null }) {
  const [balance, setBalance] = useState("");
  const [risk, setRisk] = useState("1");
  const fmt = (x: number | null | undefined) => (x == null ? "" : fmtPrice(x).replace(/,/g, ""));
  const [entry, setEntry] = useState(fmt(entry0 ?? price));
  const [stop, setStop] = useState(fmt(stop0));

  useEffect(() => setBalance(localStorage.getItem(KEY) ?? ""), []);
  useEffect(() => {
    if (balance) localStorage.setItem(KEY, balance);
  }, [balance]);

  const n = (s: string) => Number.parseFloat(s.replace(/,/g, ""));
  const r = n(risk);
  const ok = [n(balance), r, n(entry), n(stop)].every(Number.isFinite);
  const out = ok ? lotSize({ symbol, balance: n(balance), riskPct: Math.min(r, MAX_RISK), entry: n(entry), stop: n(stop) }) : null;

  const field = (label: string, value: string, set: (v: string) => void, suffix?: string) => (
    <label className="block">
      <span className="text-[12px] text-white/40">{label}</span>
      <span className="mt-1 flex h-10 items-center rounded-xl bg-white/[0.04] px-3 focus-within:ring-1 focus-within:ring-brand">
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => set(e.target.value)}
          className="w-full min-w-0 bg-transparent font-num text-[15px] text-white outline-none placeholder:text-white/25"
          placeholder="0"
        />
        {suffix && <span className="ml-2 text-[12px] text-white/40">{suffix}</span>}
      </span>
    </label>
  );

  return (
    <Panel title="Position size" sub={`USD account, risk capped at ${MAX_RISK}%`}>
      <div className="grid grid-cols-2 gap-3">
        {field("Balance", balance, setBalance, "USD")}
        {field("Risk", risk, setRisk, "%")}
        {field("Entry", entry, setEntry)}
        {field("Stop", stop, setStop)}
      </div>
      {r > MAX_RISK && <p className="mt-3 text-[13px] text-down">Over {MAX_RISK}% per trade. Sized at {MAX_RISK}% instead.</p>}
      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-white/[0.07] pt-3">
        {[
          ["Lots", out?.lots != null ? out.lots.toFixed(2) : "—"],
          ["At risk", out ? `$${Math.round(out.riskUsd).toLocaleString()}` : "—"],
          ["Stop", out ? `${Math.round(out.stopPips)} pips` : "—"],
        ].map(([k, v], i) => (
          <div key={k}>
            <dt className="text-[12px] text-white/40">{k}</dt>
            <dd className={cn("font-num font-semibold leading-7", i === 0 ? "text-[26px] text-brand" : "text-[18px] text-white")}>{v}</dd>
          </div>
        ))}
      </dl>
      {out && out.lots === null && n(entry) !== n(stop) && (
        <p className="mt-2 text-[12px] text-white/40">Lot size for this pair needs a second rate to convert to USD. Use your broker&apos;s calculator.</p>
      )}
    </Panel>
  );
}
