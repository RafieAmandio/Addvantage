import Link from "next/link";
import { cn } from "@/lib/cn";
import { BRAND, MUTE, WHITE, IsoScene, type Box, type Coin, type Tone } from "@/components/ui/Iso";
import type { BtcSnapshot } from "../types";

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

export function ViewCards({ s, view }: { s: BtcSnapshot; view: string }) {
  return (
    <nav className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {VIEWS.map((v) => {
        const on = v.key === view;
        const art = ART[v.key]!(on ? WHITE : BRAND, on ? BRAND : MUTE);
        return (
          <Link
            key={v.key}
            href={`/app/btc?view=${v.key}`}
            aria-current={on ? "page" : undefined}
            className={cn(
              "group flex flex-col rounded-2xl border p-3 transition-colors",
              on ? "border-brand/60 bg-brand/[0.07]" : "border-white/[0.08] bg-white/[0.02] hover:border-white/20",
            )}
          >
            <div className="flex h-16 items-center justify-center">
              <IsoScene {...art} u={9} className="h-full max-w-full transition-transform duration-300 group-hover:-translate-y-0.5" />
            </div>
            <div className="mt-2 text-[13px] font-semibold text-white">{v.label}</div>
            <div className={cn("truncate text-[11px]", on ? "text-brand" : "text-white/45")}>{v.read(s)}</div>
          </Link>
        );
      })}
    </nav>
  );
}
