import Link from "next/link";
import { cn } from "@/lib/cn";
import { BRAND, MUTE, WHITE, IsoScene, type Box, type Coin, type Tone } from "@/components/ui/Iso";
import type { BtcSnapshot } from "../types";
import { day, usd } from "./BtcPanels";

type Art = { boxes?: Box[]; coins?: Coin[] };

// Each view gets a small isometric scene. `a` = accent tone, `b` = body tone.
const ART: Record<string, (a: Tone, b: Tone) => Art> = {
  // Stairs with a marker on the current step.
  state: (a, b) => ({
    boxes: [
      { x: 0, y: 0, z: 0, w: 1.2, d: 2, h: 1, tone: b },
      { x: 1.2, y: 0, z: 0, w: 1.2, d: 2, h: 2, tone: b },
      { x: 2.4, y: 0, z: 0, w: 1.2, d: 2, h: 3, tone: b },
      { x: 1.45, y: 0.6, z: 2, w: 0.7, d: 0.7, h: 0.7, tone: a },
    ],
  }),
  // A ring of blocks rising and falling like a wave.
  cycle: (a, b) => ({
    boxes: Array.from({ length: 10 }, (_, i) => {
      const t = (i / 10) * Math.PI * 2;
      return { x: 2.2 + Math.cos(t) * 2.2, y: 2.2 + Math.sin(t) * 2.2, z: 0, w: 0.75, d: 0.75, h: 0.5 + 1.6 * (1 + Math.sin(t + 0.8)) / 2, tone: i === 2 ? a : b };
    }),
  }),
  // A tower with the next block coming down onto it.
  action: (a, b) => ({
    boxes: [
      { x: 0, y: 0, z: 0, w: 3, d: 3, h: 0.4, tone: b },
      { x: 0.9, y: 0.9, z: 0.4, w: 1.2, d: 1.2, h: 1.2, tone: b },
      { x: 0.9, y: 0.9, z: 1.6, w: 1.2, d: 1.2, h: 0.8, tone: b },
      { x: 0.9, y: 0.9, z: 3.3, w: 1.2, d: 1.2, h: 0.8, tone: a },
    ],
  }),
  // Columns of different heights, the tallest lit.
  evidence: (a, b) => ({
    boxes: [1.1, 2, 1.5, 3].map((h, i) => ({ x: i * 1.1, y: 0, z: 0, w: 0.85, d: 1.4, h, tone: i === 3 ? a : b })),
  }),
  // Three coin stacks.
  money: (a, b) =>
    ({
      coins: [
        ...[0, 1, 2].map((k) => ({ x: 0, y: 1.6, z: k * 0.38, tone: b })),
        ...[0, 1, 2, 3, 4].map((k) => ({ x: 1.6, y: 0, z: k * 0.38, tone: k === 4 ? a : b })),
        ...[0, 1].map((k) => ({ x: 2.6, y: 2.4, z: k * 0.38, tone: b })),
      ],
    }),
  // A small skyline on a plate.
  macro: (a, b) => ({
    boxes: [
      { x: 0, y: 0, z: 0, w: 3.6, d: 3.6, h: 0.3, tone: b },
      { x: 0.2, y: 0.2, z: 0.3, w: 1, d: 1, h: 2.6, tone: b },
      { x: 1.5, y: 0.2, z: 0.3, w: 0.9, d: 1, h: 1.4, tone: b },
      { x: 2.5, y: 0.3, z: 0.3, w: 0.9, d: 0.9, h: 2, tone: a },
      { x: 0.3, y: 1.6, z: 0.3, w: 1, d: 0.9, h: 1.1, tone: b },
      { x: 1.6, y: 1.5, z: 0.3, w: 1.6, d: 1.8, h: 0.7, tone: b },
    ],
  }),
};

const line = (s: BtcSnapshot, k: string) => s.scorecard.lines.find((l) => l.key === k)?.word ?? "n/a";

export const VIEWS = [
  { key: "state", label: "State", read: (s: BtcSnapshot) => s.posture.word },
  { key: "cycle", label: "Cycle", read: (s: BtcSnapshot) => s.stage },
  { key: "action", label: "Action", read: (s: BtcSnapshot) => `Zone ${s.posture.zones.find((z) => z.current)?.name ?? "none"}` },
  { key: "evidence", label: "Evidence", read: (s: BtcSnapshot) => `${s.evidence.total} · ${s.evidence.label}` },
  { key: "money", label: "Money", read: (s: BtcSnapshot) => line(s, "money") },
  { key: "macro", label: "Macro", read: (s: BtcSnapshot) => line(s, "macro") },
] as const;

/** Vertical rail beside the content; a sideways strip on mobile. */
export function ViewRail({ s, view }: { s: BtcSnapshot; view: string }) {
  const late = s.sources.filter((x) => x.late);
  return (
    <div className="lg:sticky lg:top-[84px]">
    {/* Price sits at the top of the rail so the rail and the panels start on one line. */}
    <div className="mb-3 flex flex-wrap items-baseline gap-x-2 rounded-xl border border-white/[0.08] px-3 py-2 lg:block lg:py-2.5">
      <div className="text-[11px] text-white/40">BTC</div>
      <div className="font-num text-[18px] font-semibold leading-6 text-white">{usd(s.price.spot ?? s.price.close, 2)}</div>
      <div className="text-[11px] text-white/40">Close {usd(s.price.close, 2)} on {day(s.dataDay)}</div>
    </div>
    <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
      {VIEWS.map((v) => {
        const on = v.key === view;
        const art = ART[v.key]!(on ? WHITE : BRAND, on ? BRAND : MUTE);
        return (
          <Link
            key={v.key}
            href={`/app/btc?view=${v.key}`}
            aria-current={on ? "page" : undefined}
            className={cn(
              "group flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 transition-colors",
              on ? "bg-brand/[0.1] text-white" : "text-white/55 hover:bg-white/[0.04] hover:text-white",
            )}
          >
            <IsoScene {...art} u={6} className={cn("h-9 w-11", on ? "btc-bob" : "btc-hover-bob")} />
            <span className="min-w-0 leading-tight">
              <span className="block text-[13px] font-semibold">{v.label}</span>
              <span className={cn("block truncate text-[11px]", on ? "text-brand" : "text-white/40")}>{v.read(s)}</span>
            </span>
          </Link>
        );
      })}
    </nav>
    <p className="mt-4 hidden px-3 text-[11px] leading-4 text-white/35 lg:block">
      Built {new Date(s.builtAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })} WIB.{" "}
      {late.length ? <span className="text-brand">{late.length} source{late.length === 1 ? "" : "s"} late.</span> : "All sources current."}
    </p>
    </div>
  );
}
