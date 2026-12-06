"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const KEY = "tv.recap2026.dismissed";
const UNTIL = Date.parse("2027-02-01T00:00:00+07:00");

/** Home banner pointing to /app/recap-2026. Dismissable, and gone after January. */
export function RecapBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try { setShow(Date.now() < UNTIL && !localStorage.getItem(KEY)); } catch { setShow(Date.now() < UNTIL); }
  }, []);
  if (!show) return null;
  const close = () => {
    setShow(false);
    try { localStorage.setItem(KEY, "1"); } catch { /* private mode: hide for this visit only */ }
  };
  return (
    <div className="relative overflow-hidden rounded-2xl bg-[#FFD400] text-[#111214]">
      <svg aria-hidden className="pointer-events-none absolute right-0 top-0 hidden h-full w-auto sm:block" viewBox="122 0 192 140">
        {CUBES.map(([x, y, c], i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            <polygon points="-17,-10 0,0 0,20 -17,10" fill={c[1]} />
            <polygon points="17,-10 0,0 0,20 17,10" fill={c[2]} />
            <polygon points="0,-20 17,-10 0,0 -17,-10" fill={c[0]} />
          </g>
        ))}
      </svg>
      <div className="relative flex flex-wrap items-center gap-4 px-5 py-5 sm:pl-7 sm:pr-[230px]">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em]">TradeVantage · 2026 Recap</p>
          <p className="mt-1.5 text-[24px] font-semibold leading-tight tracking-tight sm:text-[28px]">154 calls. +73.5R. Every one checked.</p>
          <p className="mt-1 text-[14px] font-medium text-black/70">Our first six months, replayed on real price. Filter it, open any call.</p>
        </div>
        <Link href="/app/recap-2026" className="relative shrink-0 rounded-xl bg-[#111214] px-4 py-3 text-[14px] font-semibold text-white shadow-[0_6px_18px_-6px_rgba(0,0,0,.5)] transition-transform hover:-translate-y-0.5">
          Open the recap →
        </Link>
      </div>
      <button onClick={close} aria-label="Dismiss" className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-[#FFD400] text-[13px] text-black/60 shadow hover:text-black">✕</button>
    </div>
  );
}

const W: [string, string, string] = ["#FFFFFF", "#ECEAE3", "#CFCDC6"];
const K: [string, string, string] = ["#3A3C40", "#1E1F22", "#111214"];
const Y: [string, string, string] = ["#FFE04D", "#F2C400", "#D9A900"];
// Hand-placed isometric cubes, back rows first so front cubes paint over them.
const CUBES: [number, number, [string, string, string]][] = [
  [244, 20, W], [278, 20, Y], [210, 40, Y], [261, 50, K], [295, 50, W], [176, 60, W], [227, 70, W], [278, 80, Y],
  [142, 90, K], [193, 90, Y], [244, 100, K], [210, 110, W], [295, 110, W], [261, 130, Y], [159, 130, W],
];
