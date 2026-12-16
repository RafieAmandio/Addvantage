"use client";

import { cn } from "@/lib/cn";
import { useNow } from "@/features/dashboard/hooks/useLive";
import type { CalendarEvent } from "@/features/calendar/types";
import { HEADLINE, readConditions, type Level } from "@/features/instrument/lib/conditions";

const TONE: Record<Level, { dot: string; text: string }> = {
  clear: { dot: "bg-up", text: "text-up" },
  caution: { dot: "bg-brand", text: "text-brand" },
  wait: { dot: "bg-down", text: "text-down" },
};

/** One line answer to "is now a sensible time to act on this pair", then the three checks behind it. */
export function ConditionRead({ events, usedPct, rsi1d }: { events: CalendarEvent[]; usedPct: number | null; rsi1d: number | null }) {
  const now = useNow(30_000);
  const { level, checks } = readConditions({ now, events, usedPct, rsi1d });
  return (
    <section className="grid gap-4 rounded-2xl bg-panel p-5 sm:p-6 lg:grid-cols-[260px_1fr]">
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-white/40">Right now</p>
        <p className={cn("mt-1 text-[28px] font-semibold leading-8", TONE[level].text)}>{HEADLINE[level]}</p>
        <p className="mt-1 text-[12px] text-white/40">Timing, not direction</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-3">
        {checks.map((c) => (
          <li key={c.key} className="rounded-xl bg-white/[0.03] px-4 py-3">
            <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-white/55">
              <span className={cn("h-2 w-2 rounded-full", TONE[c.level].dot)} />
              {c.label}
            </p>
            <p className="mt-1 text-[15px] leading-5 text-white">{c.detail}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
