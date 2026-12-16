"use client";

import Link from "next/link";
import { cn, formatDate, formatWibTime } from "@/lib/cn";
import { Panel, PanelLink } from "@/components/ui/Panel";
import { Countdown } from "@/features/calendar/components/EventBits";
import type { CalendarEvent } from "@/features/calendar/types";
import type { Bar } from "@/features/chart/components/PriceChart";
import { reactionPct, surprise } from "@/features/instrument/lib/conditions";

const ARROW = { 1: "▲", 0: "=", [-1]: "▼" } as const;
const name = (e: CalendarEvent) => e.title;

function When({ ts }: { ts: string }) {
  return (
    <span className="font-mono text-[11px] leading-4 text-white/40">
      {formatDate(ts).slice(0, 6)}
      <br />
      {formatWibTime(ts)}
    </span>
  );
}

const Dot = ({ e }: { e: CalendarEvent }) => (
  <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", e.impact === "high" ? "bg-brand" : "bg-white/30")} />
);

/**
 * One list for the pair's releases: what's coming (soonest first, with a countdown), a "now" line,
 * then what already printed (newest first) against forecast and how the pair moved in the hour after.
 */
export function EventTimeline({ symbol, upcoming, past, hourly }: { symbol: string; upcoming: CalendarEvent[]; past: CalendarEvent[]; hourly: Bar[] }) {
  const rowCls = "grid grid-cols-[64px_1fr_auto] items-start gap-3 py-2.5 hover:bg-white/[0.02] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand";
  return (
    <Panel title="Events" sub={`Medium and high impact for ${symbol}, WIB`} action={<PanelLink href="/app/calendar">Calendar</PanelLink>}>
      <ul className="-my-1 divide-y divide-white/[0.07]">
        {upcoming.length === 0 && <li className="py-3 text-[14px] text-white/40">Nothing scheduled in the next 72h.</li>}
        {upcoming.map((e) => (
          <li key={e.id}>
            <Link href={`/app/calendar/${e.id}`} className={rowCls}>
              <When ts={e.ts} />
              <span className="flex min-w-0 gap-2">
                <Dot e={e} />
                <span className="min-w-0">
                  <span className="block truncate text-[14px] text-white">{name(e)}</span>
                  <span className="font-num text-[12px] text-white/40">fcst {e.forecast ?? e.consensus ?? "—"} · prev {e.previous ?? "—"}</span>
                </span>
              </span>
              <Countdown ts={e.ts} className="text-right font-num text-[14px] font-semibold text-brand" />
            </Link>
          </li>
        ))}
        <li className="flex items-center gap-3 py-2" aria-label="Now">
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-white/55">Now</span>
          <span className="h-px flex-1 bg-white/20" />
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-white/30">move 1h after</span>
        </li>
        {past.length === 0 && <li className="py-3 text-[14px] text-white/40">No release in the last 7 days.</li>}
        {past.map((e) => {
          const s = surprise(e.actual, e.forecast ?? e.consensus);
          const move = reactionPct(hourly, e.ts);
          return (
            <li key={e.id}>
              <Link href={`/app/calendar/${e.id}`} className={rowCls}>
                <When ts={e.ts} />
                <span className="flex min-w-0 gap-2">
                  <Dot e={e} />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] text-white/80">{name(e)}</span>
                    <span className="font-num text-[12px] text-white/55">
                      {e.actual ? (
                        <>
                          {e.actual}
                          {s !== null && <span className="text-white/40"> {ARROW[s]} </span>}
                          <span className="text-white/40">fcst {e.forecast ?? e.consensus ?? "—"}</span>
                        </>
                      ) : (
                        <span className="text-white/40">No actual stored</span>
                      )}
                    </span>
                  </span>
                </span>
                <span className={cn("text-right font-num text-[14px] font-semibold", move === null ? "text-white/30" : move >= 0 ? "text-up" : "text-down")}>
                  {move === null ? "—" : `${move >= 0 ? "+" : ""}${move.toFixed(2)}%`}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
