import { cn } from "@/lib/cn";
import { Count } from "./Count";
import { Panel } from "@/components/ui/Panel";
import type { BtcSnapshot, Pt, Tri } from "../types";

// ------------------------------------------------------------ format

export const usd = (n: number | null | undefined, d = 0) =>
  n == null ? "n/a" : `$${n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
export const usdK = (n: number | null | undefined) => (n == null ? "n/a" : `$${(n / 1000).toFixed(1)}K`);
export const usdBig = (n: number | null | undefined) =>
  n == null ? "n/a" : Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : usd(n);
export const pct = (n: number | null | undefined, d = 1, sign = true) => (n == null ? "n/a" : `${sign && n > 0 ? "+" : ""}${n.toFixed(d)}%`);
export const num = (n: number | null | undefined, d = 2) => (n == null ? "n/a" : n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
export const btc = (n: number | null | undefined) => (n == null ? "n/a" : `${n > 0 ? "+" : ""}${Math.round(n).toLocaleString("en-US")} BTC`);
export const day = (iso: string | null | undefined) =>
  iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "n/a";

const YELLOW = "#FFD400";
const UP = "#00DD94";
const DOWN = "#FF454D";

export function Chip({ tone, children }: { tone: "up" | "down" | "warn" | "mute"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
        tone === "up" && "bg-up/15 text-up",
        tone === "down" && "bg-down/15 text-down",
        tone === "warn" && "bg-brand/15 text-brand",
        tone === "mute" && "bg-white/[0.08] text-white/55",
      )}
    >
      {children}
    </span>
  );
}

export function TriWord({ v, yes = "Passed", no = "Open" }: { v: Tri; yes?: string; no?: string }) {
  return v === null ? <Chip tone="mute">Unavailable</Chip> : v ? <Chip tone="up">{yes}</Chip> : <Chip tone="down">{no}</Chip>;
}

function Stat({ label, value, sub, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="text-[12px] text-white/45">{label}</div>
      <div className="truncate font-num text-[18px] font-semibold leading-7 text-white">{value}</div>
      {sub && <div className="text-[12px] text-white/45">{sub}</div>}
    </div>
  );
}

// ------------------------------------------------------------ charts (plain SVG)

/** Line chart over dated points. Optional horizontal guides, shaded region, log scale and markers. */
export function LineChart({
  series, h = 180, guides = [], shadeBelow, yMin, yMax, log = false, markers = [], fmt = (n: number) => n.toFixed(2), w = 720,
}: {
  series: { pts: Pt[]; color: string; width?: number; dash?: string; label?: string }[];
  h?: number;
  guides?: { y: number; label: string; color?: string }[];
  shadeBelow?: number;
  yMin?: number;
  yMax?: number;
  log?: boolean;
  markers?: { date: string; label: string }[];
  fmt?: (n: number) => string;
  /** viewBox width; set it near the rendered width so the axis text stays readable in narrow panels. */
  w?: number;
}) {
  const W = w;
  const P = { l: 8, r: 64, t: 10, b: 22 };
  const all = series.flatMap((s) => s.pts.map((p) => p.v)).filter((v): v is number => v != null && (!log || v > 0));
  const dates = series[0]!.pts.map((p) => p.date);
  if (all.length < 2 || dates.length < 2) return <p className="text-[13px] text-white/40">Not enough data yet.</p>;
  const f = (v: number) => (log ? Math.log(v) : v);
  const lo = f(yMin ?? Math.min(...all, ...guides.map((g) => g.y)));
  const hi = f(yMax ?? Math.max(...all, ...guides.map((g) => g.y)));
  const t0 = Date.parse(dates[0]!);
  const t1 = Date.parse(dates.at(-1)!);
  const x = (d: string) => P.l + ((Date.parse(d) - t0) / (t1 - t0 || 1)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - (f(v) - lo) / (hi - lo || 1)) * (h - P.t - P.b);
  const path = (pts: Pt[]) => {
    let d = "";
    let pen = false;
    for (const p of pts) {
      if (p.v == null || (log && p.v <= 0)) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${x(p.date).toFixed(1)},${y(p.v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const years = [...new Set(dates.map((d) => d.slice(0, 4)))];
  const tickYears = years.length > 8 ? years.filter((_, i) => i % 2 === 0) : years;
  const monthTicks = years.length <= 1 ? [dates[0]!, dates[Math.floor(dates.length / 2)]!, dates.at(-1)!] : null;
  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="w-full" role="img">
      {shadeBelow != null && <rect x={P.l} y={y(shadeBelow)} width={W - P.l - P.r} height={Math.max(0, h - P.b - y(shadeBelow))} fill={UP} opacity={0.07} />}
      {guides.map((g) => (
        <g key={g.label}>
          <line x1={P.l} x2={W - P.r} y1={y(g.y)} y2={y(g.y)} stroke={g.color ?? "rgba(255,255,255,.25)"} strokeDasharray="3 3" />
          <text x={W - P.r + 4} y={y(g.y) + 4} fontSize={11} fill={g.color ?? "rgba(255,255,255,.5)"}>{g.label}</text>
        </g>
      ))}
      {series.map((s, i) => (
        <path key={i} d={path(s.pts)} fill="none" stroke={s.color} strokeWidth={s.width ?? 1.6} strokeDasharray={s.dash} strokeLinejoin="round" {...(s.dash ? {} : { pathLength: 1, className: "btc-draw" })} />
      ))}
      {(() => {
        // End labels, pushed apart so they never overlap.
        const labels = series
          .map((s) => ({ s, last: [...s.pts].reverse().find((p) => p.v != null && (!log || p.v > 0)) }))
          .filter((l) => l.last && l.s.label)
          .map((l) => ({ text: l.s.label!, color: l.s.color, y: y(l.last!.v!) + 4 }))
          .sort((a, b) => a.y - b.y);
        for (let i = 1; i < labels.length; i++) labels[i]!.y = Math.max(labels[i]!.y, labels[i - 1]!.y + 12);
        return labels.map((l) => <text key={l.text} x={W - P.r + 4} y={l.y} fontSize={11} fill={l.color}>{l.text}</text>);
      })()}
      {markers.map((m) => (
        <g key={m.date}>
          <line x1={x(m.date)} x2={x(m.date)} y1={P.t} y2={h - P.b} stroke="rgba(255,255,255,.18)" />
          <text x={x(m.date) + 3} y={P.t + 10} fontSize={10} fill="rgba(255,255,255,.55)">{m.label}</text>
        </g>
      ))}
      {(() => {
        // Hover columns: CSS shows the date and first-series value under the pointer, no client JS.
        const n = dates.length;
        const step = Math.max(1, Math.ceil(n / 90));
        const colW = ((W - P.l - P.r) / n) * step;
        const main = series[0]!.pts;
        const cols = [];
        for (let i = 0; i < n; i += step) {
          const v = main[i]?.v;
          if (v == null || (log && v <= 0)) continue;
          const cx = x(dates[i]!);
          const label = `${day(dates[i]!)} · ${fmt(v)}`;
          const right = cx > (W - P.r) * 0.6;
          cols.push(
            <g key={i} className="btc-hit">
              <rect x={cx - colW / 2} y={P.t} width={colW} height={h - P.t - P.b} fill="transparent" />
              <g className="btc-tip" pointerEvents="none">
                <line x1={cx} x2={cx} y1={P.t} y2={h - P.b} stroke="rgba(255,255,255,.35)" />
                <circle cx={cx} cy={y(v)} r={3.5} fill={series[0]!.color} stroke="#0B0B0B" strokeWidth={1.5} />
                <rect x={right ? cx - 8 - label.length * 5.6 : cx + 6} y={P.t} width={label.length * 5.6 + 4} height={16} rx={4} fill="#1A1A1A" stroke="rgba(255,255,255,.12)" />
                <text x={right ? cx - 6 : cx + 8} y={P.t + 11.5} fontSize={10} fill="#fff" textAnchor={right ? "end" : "start"}>{label}</text>
              </g>
            </g>,
          );
        }
        return cols;
      })()}
      {(monthTicks ?? tickYears.map((yy) => `${yy}-01-01`)).filter((d) => Date.parse(d) >= t0).map((d) => (
        <text key={d} x={x(d)} y={h - 6} fontSize={10} fill="rgba(255,255,255,.4)">{monthTicks ? day(d) : d.slice(0, 4)}</text>
      ))}
      {/* min and max labels give way to a guide label sitting on top of them */}
      {!guides.some((g) => Math.abs(y(g.y) - P.t) < 14) && <text x={W - P.r + 4} y={P.t + 8} fontSize={10} fill="rgba(255,255,255,.35)">{fmt(log ? Math.exp(hi) : hi)}</text>}
      {!guides.some((g) => Math.abs(y(g.y) - (h - P.b)) < 14) && <text x={W - P.r + 4} y={h - P.b} fontSize={10} fill="rgba(255,255,255,.35)">{fmt(log ? Math.exp(lo) : lo)}</text>}
    </svg>
  );
}

/** Horizontal 0..max bar with a marker, band edges and labels. */
function ScaleBar({ value, min = 0, max = 1, edges = [], colors, marker = YELLOW }: { value: number | null; min?: number; max?: number; edges?: number[]; colors?: string[]; marker?: string }) {
  const pos = (v: number) => `${((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100}%`;
  const stops = [min, ...edges, max];
  return (
    <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
      {colors &&
        stops.slice(0, -1).map((s, i) => (
          <div key={i} className="absolute top-0 h-full" style={{ left: pos(s), width: `calc(${pos(stops[i + 1]!)} - ${pos(s)})`, background: colors[i], opacity: 0.35 }} />
        ))}
      {value != null && <div className="btc-marker absolute top-[-2px] h-[14px] w-[3px] rounded" style={{ left: `calc(${pos(value)} - 1px)`, background: marker }} />}
    </div>
  );
}

// ------------------------------------------------------------ State view

const POSTURE_TONE: Record<string, string> = { "Trim more": DOWN, Trim: DOWN, Hold: "#EEEEEE", Wait: YELLOW, Add: UP, "Add more": UP };

export function PostureCard({ s }: { s: BtcSnapshot }) {
  const p = s.posture;
  const activeWarnings = Object.entries(s.warnings).filter(([, w]) => w.active);
  return (
    <Panel title="Today's read" sub={`Daily data to ${day(s.dataDay)}. Built ${new Date(s.builtAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })} WIB.`}>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div className="font-num text-[44px] font-semibold leading-[48px]" style={{ color: POSTURE_TONE[p.word] }}>{p.word}</div>
        <div className="pb-1 text-[13px] text-white/55">
          Since {day(p.since)} · {p.days} day{p.days === 1 ? "" : "s"} · stage <span className="text-white">{s.stage}</span>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-1 sm:grid-cols-6">
        {p.order.map((w) => (
          <div key={w} className={cn("whitespace-nowrap rounded-md py-1.5 text-center text-[12px] font-semibold transition-colors", w === p.word ? "btc-glow text-black" : "bg-white/[0.05] text-white/45 hover:bg-white/[0.09] hover:text-white/70")} style={w === p.word ? { background: POSTURE_TONE[w] } : undefined}>
            {w}
          </div>
        ))}
      </div>
      <p className="mt-4 text-[14px] leading-6 text-white/80">{p.summary || "Every condition for this plan word holds."}</p>
      {p.word === "Wait" && activeWarnings.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-white/55">
          Waiting on:
          {activeWarnings.map(([k]) => <Chip key={k} tone="warn">{WARN_WORDS[k] ?? k}</Chip>)}
        </div>
      )}
      {!s.sourcesCurrent && (
        <p className="mt-3 rounded-lg bg-brand/10 px-3 py-2 text-[12px] text-brand">
          A required source is missing or late ({s.sources.filter((x) => x.required && x.late).map((x) => x.name).join(", ")}), so the plan stays at Wait.
        </p>
      )}
    </Panel>
  );
}

export function CostMap({ s }: { s: BtcSnapshot }) {
  const L = s.levels;
  const close = s.price.close;
  const ticks = [
    { k: "Realized price", v: L.realized },
    { k: "LTH cost", v: L.lth },
    { k: "STH cost", v: L.sth },
    { k: "True market mean", v: L.tmm },
  ]
    .filter((t): t is { k: string; v: number } => t.v != null)
    .sort((a, b) => a.v - b.v);
  const lo = Math.min(close, ...ticks.map((t) => t.v)) * 0.92;
  const hi = Math.max(close, ...ticks.map((t) => t.v), (L.realized ?? 0) * 1.25) * 1.04;
  const pct = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const pos = (v: number) => `${pct(v)}%`;
  // Labels alternate above and below in price order; the ends anchor inward so they stay inside the card.
  const anchor = (v: number) => (pct(v) < 18 ? "-translate-x-2" : pct(v) > 82 ? "-translate-x-[calc(100%-8px)]" : "-translate-x-1/2");
  return (
    <Panel title="Cost map" sub={`Last close ${usd(close, 2)} · ${num(s.drawdown.fromHighPct, 2)}% below the ${usd(s.drawdown.high, 2)} high of ${day(s.drawdown.highDate)} · ${s.drawdown.daysSinceHigh} days since`}>
      <div className="relative mt-8 h-3 rounded-full bg-white/[0.06]">
        {L.realized != null && <div className="absolute top-0 h-full rounded-full bg-up/20" style={{ left: pos(L.realized), width: `calc(${pos(L.realized * 1.25)} - ${pos(L.realized)})` }} title="Realized price to 1.25x" />}
        {ticks.map((t, i) => (
          <div key={t.k} className="absolute top-[-6px]" style={{ left: pos(t.v) }}>
            <div className="h-6 w-px bg-white/50" />
            <div className={cn("absolute w-max text-[11px] text-white/60", anchor(t.v), i % 2 ? "top-7" : "-top-6")}>
              {t.k} {usdK(t.v)}
            </div>
          </div>
        ))}
        <div className="absolute top-[-4px] h-5 w-5 -translate-x-1/2 rounded-full border-2 border-black" style={{ left: pos(close), background: YELLOW }} title={`Close ${usd(close, 2)}`} />
      </div>
      <div className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Closes below realized" value={s.underRpStreak} sub="14 in a row starts warning 2" />
        <Stat label="Cycle low close" value={usd(s.drawdown.low, 2)} sub={`${day(s.drawdown.lowDate)} · ${s.drawdown.daysSinceLow}d ago`} />
        <Stat label="Max drawdown" value={`${num(s.drawdown.depthPct, 2)}%`} sub="high to cycle low" />
        <Stat label="CVDD" value={usd(L.cvdd)} sub={`Balanced ${usd(L.balanced)}`} />
      </div>
    </Panel>
  );
}

export function RiskCard({ s }: { s: BtcSnapshot }) {
  const r = s.cwRisk;
  const weeks = r.bandSince ? Math.floor((Date.parse(s.dataDay) - Date.parse(r.bandSince)) / (7 * 86_400_000)) : null;
  return (
    <Panel title="Cycle Risk" sub="Weekly RSI and price vs the 200-week average, plus MVRV Z and Puell, each ranked against history. 0 is the cheapest reading on record.">
      <div className="flex items-baseline gap-3">
        <span className="font-num text-[36px] font-semibold text-white">{r.score == null ? "n/a" : <Count value={r.score} decimals={4} duration={900} />}</span>
        <Chip tone={r.band === "buy" ? "up" : r.band === "sell" ? "down" : "mute"}>{r.band === "buy" ? "0 to 0.30" : r.band === "hold" ? "0.30 to 0.60" : r.band === "sell" ? "0.60 to 1.0" : "unconfirmed"}</Chip>
        {weeks != null && <span className="text-[12px] text-white/45">held the band {weeks} week{weeks === 1 ? "" : "s"} (confirmed {day(r.bandSince)})</span>}
      </div>
      <ScaleBar value={r.score} edges={[0.3, 0.6]} colors={[UP, "#888", DOWN]} />
      <div className="mt-4 grid grid-cols-2 gap-3 text-[12px] sm:grid-cols-4">
        <Stat label="Weekly RSI" value={num(r.weeklyRsi, 1)} sub={`rank ${num(r.parts.weekly_rsi, 4)}`} />
        <Stat label="vs 200w average" value={pct((r.dist200w ?? 0) * 100, 1)} sub={`rank ${num(r.parts.dist_200w, 4)}`} />
        <Stat label="MVRV Z rank" value={num(r.parts.mvrv_z, 4)} sub={`on-chain half ${num(r.onchainPillar, 4)}`} />
        <Stat label="Puell rank" value={num(r.parts.puell, 4)} sub={`price half ${num(r.pricePillar, 4)}`} />
      </div>
      <div className="mt-4 text-[12px] text-white/45">Last 30 days</div>
      <LineChart series={[{ pts: r.last30, color: YELLOW }]} yMin={0} yMax={Math.max(0.35, ...r.last30.map((p) => p.v ?? 0))} shadeBelow={0.3} guides={[{ y: 0.3, label: "0.30" }]} fmt={(n) => n.toFixed(2)} h={120} w={420} />
    </Panel>
  );
}

const LINE_NAMES: Record<string, string> = { longRun: "Long run", cycle: "Cycle", money: "Money", macro: "Macro", timing: "Timing" };

export function Scorecard({ s }: { s: BtcSnapshot }) {
  return (
    <Panel title="Five lines" sub="Score 0 to 100 with the 7-day change. Squares: the last 8 weeks.">
      <div className="divide-y divide-white/[0.06]">
        {s.scorecard.lines.map((l) => (
          <div key={l.key} className="grid grid-cols-[minmax(0,1fr)_88px_auto] items-center gap-x-4 py-3">
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-white">{LINE_NAMES[l.key]}</div>
              <div className="truncate text-[12px] text-white/55">{l.word}</div>
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-num text-[20px] font-semibold leading-none text-white">{l.score == null ? "n/a" : <Count value={l.score} />}</span>
                {l.change7 != null && <span className={cn("text-[11px]", l.change7 > 0 ? "text-up" : l.change7 < 0 ? "text-down" : "text-white/40")}>{l.change7 > 0 ? "+" : ""}{l.change7}</span>}
              </div>
              <div className="mt-1.5"><ScaleBar value={l.score} max={100} /></div>
            </div>
            <div className="flex gap-[3px]" aria-label="last 8 weeks">
              {l.weekly8.map((v, i) => (
                <span key={i} title={v == null ? "no reading" : `${8 - i} week${i === 7 ? "" : "s"} ago: ${v}`} className="btc-pop h-3.5 w-3.5 rounded-[3px] transition-transform hover:scale-125" style={{ background: v == null ? "rgba(255,255,255,.05)" : `rgba(255,212,0,${0.12 + (v / 100) * 0.88})`, animationDelay: `${200 + i * 40}ms` }} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

const CHECK_WORDS: Record<string, string> = {
  lth_capitulation_cool: "Long-term holder selling cools",
  etf_dual_gate: "ETF flows steady and active",
  reclaim_sth: "Close back above recent-buyer cost",
  reclaim_tmm: "Close back above the true market mean",
  spot_followthrough: "Spot buying follows through",
  options_dual_resolve: "Options fear resolves",
};
export const WARN_WORDS: Record<string, string> = {
  lth_stress_reaccelerate: "Long-term holder stress speeds up",
  reject_toward_realized: "14 closes below realized price",
  etf_bleed_resumes: "ETF outflows resume",
  options_crash_premium_spike: "Crash protection spikes",
};

export function ChecksCard({ s }: { s: BtcSnapshot }) {
  const bar = s.recoveryBar.parts;
  return (
    <Panel title={`Recovery checks · ${s.checksPassed} of 6`} sub="A confirmed recovery needs a close above the true market mean, 4 or more checks including the recent-buyer reclaim, a 20%+ drawdown behind it, and no warning.">
      <ul className="space-y-2.5">
        {Object.entries(s.checks).map(([k, c]) => (
          <li key={k} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px] text-white">{CHECK_WORDS[k] ?? k}</div>
              <div className="text-[12px] text-white/45">{c.detail}</div>
            </div>
            <TriWord v={c.pass} />
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-white/[0.06] pt-3 text-[12px]">
        <span className="text-white/45">Recovery bar:</span>
        {Object.entries(bar).map(([k, v]) => <Chip key={k} tone={v === null ? "mute" : v ? "up" : "down"}>{k.replace(/_/g, " ")}</Chip>)}
      </div>
    </Panel>
  );
}

export function WarningsCard({ s }: { s: BtcSnapshot }) {
  return (
    <Panel title={`Before the plan can change · ${s.warningsActive} active`} sub="Any active warning blocks a staged buy.">
      <ul className="space-y-2.5">
        {Object.entries(s.warnings).map(([k, w]) => (
          <li key={k} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px] text-white">{WARN_WORDS[k] ?? k}</div>
              <div className="text-[12px] text-white/45">{w.detail}</div>
            </div>
            {w.active === null ? <Chip tone="mute">Unavailable</Chip> : w.active ? <Chip tone="down">Active</Chip> : <Chip tone="up">Not active</Chip>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function ClocksCard({ s }: { s: BtcSnapshot }) {
  const c = s.clocks;
  const pw = s.priceWatch;
  return (
    <Panel title="Clocks and price watch">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Stat label="Days from the high" value={c.fromHigh} sub={`average bear ${c.avgBear} days`} />
        <Stat label="Days from the 2022 low" value={c.from2022Low} sub={`low window ${c.lowWindow[0]} to ${c.lowWindow[1]}`} />
        <Stat label="Halving day" value={c.halvingDay} sub="of about 1,460" />
        <Stat label="Weekly close (Fri)" value={usd(pw.weeklyClose, 2)} />
        <Stat label="20w SMA / 21w EMA" value={`${usdK(Math.min(pw.sma20w, pw.ema21w))} to ${usdK(Math.max(pw.sma20w, pw.ema21w))}`} />
        <Stat label="50w average" value={usd(pw.sma50w, 2)} />
      </div>
    </Panel>
  );
}

export function RangeCard({ s }: { s: BtcSnapshot }) {
  const n = s.nextTest;
  const [lo, hi] = n.range7d;
  const close = s.price.close;
  const pos = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <Panel title="Next test and 7-day range" sub={`Nearest holder cost: ${n.level.toUpperCase()} at ${usd(n.price, 2)}. Odds of a close at or past it within 7 days, random walk without drift: ${n.odds == null ? "n/a" : `${(n.odds * 100).toFixed(1)}%`}.`}>
      <div className="relative mt-6 h-3 rounded-full bg-white/[0.08]">
        <div className="absolute top-[-6px] h-6 w-px bg-white/60" style={{ left: pos(n.price) }} />
        <div className="absolute top-[-4px] h-5 w-5 -translate-x-1/2 rounded-full border-2 border-black" style={{ left: pos(close), background: YELLOW }} />
      </div>
      <div className="mt-3 flex justify-between text-[12px] text-white/55">
        <span>{usd(lo, 2)}</span>
        <span>{usd(hi, 2)}</span>
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------ Cycle view

export function ProximityCard({ s }: { s: BtcSnapshot }) {
  const p = s.proximity;
  return (
    <Panel title={`Bottom proximity · ${p.score.toFixed(1)}`} sub={`${p.points} of 96 points. 75 and above has lit up at every major low. Crash lows: ${p.crashLows.map((c) => `${c.label} ${c.score == null ? "n/a" : Math.round(c.score)}`).join(", ")}.`}>
      <LineChart series={[{ pts: p.history, color: YELLOW, width: 1.2 }]} yMin={0} yMax={100} guides={[{ y: 75, label: "75 lit", color: UP }]} markers={p.crashLows.map((c) => ({ date: c.date, label: c.label }))} fmt={(n) => n.toFixed(0)} h={200} w={560} />
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[12px] sm:grid-cols-3">
        {Object.entries(p.parts).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-2">
            <span className="text-white/55">{k.replace(/_/g, " ")} <span className="text-white/35">{v.value == null ? "" : num(v.value, Math.abs(v.value) >= 100 ? 0 : 4)}</span></span>
            <span className={cn("font-num", v.pts === v.max ? "text-up" : v.pts > 0 ? "text-white" : "text-white/35")}>{v.pts}/{v.max}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function PositionCard({ s }: { s: BtcSnapshot }) {
  return (
    <Panel title={`Cycle position · ${s.phase.phase}`} sub={`Stage ${s.stage}. Trend ${s.trend.word}. Phase share ${s.phase.share.toFixed(0)}% of votes (weights not published; each voter counts 1).`}>
      <div className="grid grid-cols-4 gap-2">
        {Object.entries(s.phase.votes).map(([k, v]) => (
          <div key={k} className={cn("rounded-lg p-3", k === s.phase.phase ? "bg-brand/15" : "bg-white/[0.04]")}>
            <div className="text-[12px] text-white/55">{k}</div>
            <div className="font-num text-[20px] font-semibold text-white">{v}</div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function DeepCard({ s }: { s: BtcSnapshot }) {
  const d = s.deep;
  return (
    <Panel title={`Capitulation depth · ${d.level}`} sub={`${d.met} of 4 deep checks met. Price below realized price reads capitulation; 3 of 4 reads deep.`}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {d.rows.map((r) => (
          <div key={r.key} className="rounded-lg bg-white/[0.04] p-3">
            <div className="text-[12px] text-white/55">{r.key.replace(/_/g, " ")}</div>
            <div className="font-num text-[18px] font-semibold text-white">{num(r.value, 4)}</div>
            <div className="text-[12px] text-white/45">line {num(r.line, 3)}{r.levelPrice ? ` · ${usd(r.levelPrice, 2)}` : ""}</div>
            <div className="mt-1"><Chip tone={r.met ? "up" : "mute"}>{r.met ? "Met" : "Open"}</Chip></div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function TopCard({ s }: { s: BtcSnapshot }) {
  const t = s.top;
  return (
    <Panel title={`Top signals · ${t.fired} of ${t.of}`} sub={`Stage ${t.stage}. Adaptive line = 95th percentile of the last 4 years, kept inside the classic range.`}>
      <div className="divide-y divide-white/[0.06] text-[13px]">
        {t.rows.map((r) => (
          <div key={r.key} className="flex items-center justify-between gap-3 py-2">
            <span className="text-white/80">{r.key.replace(/_/g, " ")}</span>
            <span className="font-num text-white/55">{num(r.value, 3)} vs {num(r.adaptive, 3)}</span>
            <Chip tone={r.firedAdaptive ? "down" : "mute"}>{r.firedExtreme ? "Extreme" : r.firedAdaptive ? "Fired" : "Not fired"}</Chip>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 py-2"><span className="text-white/80">weekly average stack</span><span className="font-num text-white/55">{t.maStack} of 4</span><Chip tone={t.maStack === 4 ? "down" : "mute"}>{t.maStack === 4 ? "Fired" : "Not fired"}</Chip></div>
        <div className="flex items-center justify-between gap-3 py-2"><span className="text-white/80">cycle exhaustion</span><span /><Chip tone={t.exhaustion ? "down" : "mute"}>{t.exhaustion ? "Fired" : "Not fired"}</Chip></div>
      </div>
    </Panel>
  );
}

export function RiskHistoryCard({ s }: { s: BtcSnapshot }) {
  return (
    <Panel title="Cycle Risk since 2013" sub="Weekly samples. Below 0.30 is the buy band; 0.60 and up is the sell side.">
      <LineChart series={[{ pts: s.cwRisk.weekly, color: YELLOW, width: 1.2 }]} yMin={0} yMax={1} shadeBelow={0.3} guides={[{ y: 0.3, label: "0.30" }, { y: 0.6, label: "0.60", color: DOWN }]} fmt={(n) => n.toFixed(1)} h={200} />
    </Panel>
  );
}

// ------------------------------------------------------------ Action view

export function LevelsChart({ s }: { s: BtcSnapshot }) {
  const H = s.levelsHistory;
  const col = (k: keyof (typeof H)[number]) => H.map((r) => ({ date: r.date, v: r[k] as number | null }));
  return (
    <Panel title="Bitcoin price and cycle levels" sub="Last 4 years, log scale.">
      <LineChart
        log
        h={260}
        fmt={(n) => usdK(n)}
        series={[
          { pts: col("sma200w"), color: "#8B5CF6", label: "200w" },
          { pts: col("realized"), color: UP, label: "Realized" },
          { pts: col("sth"), color: "#38BDF8", label: "STH" },
          { pts: col("tmm"), color: "#F97316", label: "TMM", dash: "4 3" },
          { pts: col("cvdd"), color: "rgba(255,255,255,.35)", label: "CVDD", dash: "2 3" },
          { pts: col("close"), color: YELLOW, width: 1.8 },
        ]}
      />
    </Panel>
  );
}

export function PlanCard({ s }: { s: BtcSnapshot }) {
  const p = s.posture;
  const b = p.budget.buy;
  return (
    <Panel title="Planned buying budget" sub={`Weekly buys ${b.weekly}% (${b.tranches} tranches of ${(b.weekly / b.tranches).toFixed(2)}%), price-zone buys ${b.zones}%, recovery buys ${b.recovery}%. Zones are multiples of realized price; a price on a boundary belongs to the upper zone.`}>
      <table className="w-full text-[13px]">
        <thead className="text-left text-[12px] text-white/45">
          <tr><th className="pb-2 font-normal">Zone</th><th className="pb-2 font-normal">x Realized</th><th className="pb-2 font-normal">Range</th><th className="pb-2 text-right font-normal">Share</th></tr>
        </thead>
        <tbody className="divide-y divide-white/[0.06]">
          {p.zones.map((z) => (
            <tr key={z.key} className={z.current ? "text-brand" : "text-white/80"}>
              <td className="py-2">{z.key} {z.name}{z.current ? " · you are here" : ""}</td>
              <td className="py-2 font-num">{z.lo.toFixed(2)} to {z.hi.toFixed(2)}</td>
              <td className="py-2 font-num">{usd(z.from, 2)} to {usd(z.to, 2)}</td>
              <td className="py-2 text-right font-num">{z.share}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.deepArmed && <p className="mt-3 text-[12px] text-white/55">The deep share is armed: it opens below {usd((s.levels.realized ?? 0) * 0.88, 2)} while clearing warnings is the only open condition.</p>}
    </Panel>
  );
}

const COND: Record<string, string> = {
  current_authorities: "Sources current", top_gate: "Top signals not active", risk_permission: "Cycle Risk confirmed 0 to 0.30",
  bottom_zone: "Stage Nearing lows or Low watch", bottom_clear: "No warning active", coverage: "Decision inputs present",
  projection: "Price inside a buy zone", risk_sell_5: "Cycle Risk 0.60+ for 5 closes", top_watch: "Top watch",
  recovery_priority: "No recovery in progress", top_active: "Top signals active", exhaustion: "Cycle exhaustion",
  recovering: "Stage Recovering", etf: "ETF flows measured",
};
const ROUTE_NAMES = { staged: "Staged buy (Add)", recoveryBuy: "Recovery buy (Add more)", stagedSell: "Staged sell (Trim)", topSell: "Top sell (Trim more)" } as const;

export function RoutesCard({ s }: { s: BtcSnapshot }) {
  return (
    <Panel title="Buy and sell conditions" sub="Every condition on a route must pass. A missing or late one stays unavailable.">
      <div className="grid gap-5 sm:grid-cols-2">
        {(Object.keys(ROUTE_NAMES) as (keyof typeof ROUTE_NAMES)[]).map((k) => (
          <div key={k}>
            <div className="mb-2 text-[13px] font-semibold text-white">{ROUTE_NAMES[k]}</div>
            <ul className="space-y-1.5">
              {Object.entries(s.posture.routes[k]).map(([c, v]) => (
                <li key={c} className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-white/70">{COND[c] ?? c}</span>
                  <TriWord v={v} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function TimingCard({ s }: { s: BtcSnapshot }) {
  const o = s.positioning.options;
  const f = s.positioning.funding;
  return (
    <Panel title="Timing evidence" sub="Funding inside -5% to +25% a year is neutral. Options are supportive when near-dated volatility is 5%+ dearer than far, or DVOL is above 70.">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Funding, 7d avg" value={pct(f?.avg7d, 2)} sub={f ? Object.entries(f.byVenue).map(([k, v]) => `${k} ${pct(v, 2)}`).join(" · ") : "unavailable"} />
        <Stat label="DVOL" value={num(o?.dvol, 2)} sub="neutral 35 to 70" />
        <Stat label="IV near / far" value={o ? `${num(o.frontIv, 1)} / ${num(o.backIv, 1)}` : "n/a"} sub={o ? pct((o.frontIv / o.backIv - 1) * 100, 1) : undefined} />
        <Stat label="Put/call · 1w 25d skew" value={o ? num(o.putCall, 4) : "n/a"} sub={o?.skew25d1w != null ? `skew ${o.skew25d1w.toFixed(4)}` : "skew n/a"} />
        <Stat label="Futures open interest" value={usdBig(s.positioning.oiUsd)} sub="Binance, OKX, Bybit" />
        <Stat label="US spot premium" value={pct(s.positioning.usPremium, 3)} sub="Coinbase vs Binance" />
      </div>
      <div className="mt-4 text-[12px] text-white/45">Funding by day, OI-weighted, % a year</div>
      <LineChart series={[{ pts: s.positioning.fundingDaily, color: YELLOW }]} guides={[{ y: 0, label: "0" }]} fmt={(n) => `${n.toFixed(1)}%`} h={120} w={560} />
    </Panel>
  );
}

// ------------------------------------------------------------ Evidence view

export function ThermometerCard({ s }: { s: BtcSnapshot }) {
  const t = s.thermometer;
  return (
    <Panel title={`Bitcoin Thermometer · ${t.score == null ? "withheld" : `${t.score.toFixed(1)} ${t.zone}`}`} sub="Seven heat curves, weighted. Context only; it changes no plan condition.">
      <ScaleBar value={t.score} max={100} edges={[20, 40, 55, 70]} colors={["#38BDF8", "#7DD3FC", "#888", "#F97316", DOWN]} />
      <div className="mt-2 flex justify-between text-[11px] text-white/40"><span>Ice Cold</span><span>Cold</span><span>Warm</span><span>Hot</span><span>Burning</span></div>
      <div className="mt-5 divide-y divide-white/[0.06] text-[12px]">
        <div className="grid grid-cols-[minmax(0,1fr)_72px_minmax(0,1fr)_36px] gap-3 pb-1.5 text-[11px] text-white/35">
          <span>Curve</span><span className="text-right">Value</span><span>Heat 0 to 100</span><span className="text-right">Weight</span>
        </div>
        {Object.entries(t.parts).map(([k, p]) => (
          <div key={k} className="-mx-2 grid grid-cols-[minmax(0,1fr)_72px_minmax(0,1fr)_36px] items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-white/[0.04]">
            <span className="truncate text-white/75">{THERMO[k]?.name ?? k}</span>
            <span className="text-right font-num text-white/55">{p.value == null ? "n/a" : (THERMO[k]?.fmt ?? ((v: number) => num(v, 2)))(p.value)}</span>
            <div className="flex items-center gap-2">
              <div className="relative h-2 flex-1 rounded-full bg-white/[0.06]">
                {p.heat != null && <div className="btc-growx absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(p.heat, 2)}%`, background: heatColor(p.heat), transformOrigin: "left" }} />}
              </div>
              <span className="w-8 text-right font-num text-white">{p.heat == null ? "n/a" : p.heat.toFixed(0)}</span>
            </div>
            <span className="text-right font-num text-white/40">{Math.round(p.weight)}%</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

const LAYER_NAMES = { macro: "Macro", cycle: "Cycle", onchain: "On-chain", positioning: "Positioning" } as const;

const x2 = (v: number) => `${v.toFixed(2)}x`;
const EV_FORMAT: Record<string, (v: number) => string> = {
  m2: (v) => pct(v), dxy: (v) => pct(v), fed_bs: (v) => pct(v, 2),
  curve: (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)} pts`, real_yield: (v) => pct(v, 2, false), hy: (v) => pct(v, 2, false),
  ma_stack: (v) => `${v} of 4`, aviv: x2, halving: (v) => `day ${Math.round(v)}`, drawdown: (v) => pct(-v),
  bottom_checks: (v) => `${v} of 2`, lth_mvrv: x2, sth_mvrv: x2, liveliness: (v) => v.toFixed(3),
  realized_loss: (v) => `rank ${Math.round(v * 100)}%`, us_premium: (v) => pct(v, 2), ibit: (v) => `${v.toFixed(2)}x avg`,
  cex_netflow: (v) => btc(v), oi_24h: (v) => pct(v), lth_sopr: (v) => v.toFixed(3),
  funding: (v) => `${v.toFixed(1)}% yr`, dvol: (v) => v.toFixed(1), iv_term: (v) => pct(v), skew: (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)} pts`,
  oi_mcap: (v) => pct(v, 2, false),
};
const evValue = (k: string, v: number | null) => (v == null ? "n/a" : (EV_FORMAT[k] ?? ((n: number) => num(n, 2)))(v));

const THERMO: Record<string, { name: string; fmt: (v: number) => string }> = {
  mvrv_z: { name: "MVRV Z-score", fmt: (v) => v.toFixed(2) },
  nupl: { name: "NUPL", fmt: (v) => v.toFixed(3) },
  funding_ema30: { name: "Funding, 30-day", fmt: (v) => `${v.toFixed(1)}% yr` },
  sopr: { name: "SOPR", fmt: (v) => v.toFixed(3) },
  puell: { name: "Puell multiple", fmt: (v) => v.toFixed(2) },
  reserve_risk: { name: "Reserve risk", fmt: (v) => v.toFixed(4) },
  rhodl: { name: "RHODL ratio", fmt: (v) => Math.round(v).toLocaleString("en-US") },
};
const heatColor = (h: number) => (h < 20 ? "#38BDF8" : h < 40 ? "#7DD3FC" : h < 55 ? "#888" : h < 70 ? "#F97316" : DOWN);

export function EvidenceCard({ s }: { s: BtcSnapshot }) {
  const e = s.evidence;
  return (
    <Panel
      title={`Current evidence score · ${e.total.toFixed(1)} ${e.label}`}
      sub={`${e.agreePct.toFixed(0)}% of 26 inputs agree with the total${e.agreeLeads ? " (under 65%, so read it as neutral)" : ""}. Helping ${e.helping}, hurting ${e.hurting}, strength ${e.strength}. Halving phase: ${e.halvingPhase}.`}
    >
      <div className="mb-4 grid grid-cols-4 gap-2">
        {(Object.keys(LAYER_NAMES) as (keyof typeof LAYER_NAMES)[]).map((k) => (
          <div key={k} className="rounded-lg bg-white/[0.04] p-3 transition-colors hover:bg-white/[0.07]">
            <div className="text-[12px] text-white/55">{LAYER_NAMES[k]}</div>
            <div className={cn("font-num text-[18px] font-semibold", e.layers[k]! > 0 ? "text-up" : e.layers[k]! < 0 ? "text-down" : "text-white")}><Count value={e.layers[k]!} decimals={1} signed /></div>
          </div>
        ))}
      </div>
      <div className="divide-y divide-white/[0.06] text-[12px]">
        {e.rows.filter((r) => !r.hidden).map((r) => (
          <div key={r.key} className="-mx-2 grid grid-cols-[1fr_90px_120px] items-center gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-white/[0.04]">
            <span className="text-white/75">{r.label}</span>
            <span className="text-right font-num text-white/45">{evValue(r.key, r.value)}</span>
            <div className="relative h-3 rounded bg-white/[0.04]">
              <div className="absolute left-1/2 top-0 h-full w-px bg-white/20" />
              {r.weighted != null && r.weighted !== 0 && (
                <div className="btc-growx absolute top-0 h-full rounded" style={{ left: r.weighted > 0 ? "50%" : `${50 + (r.weighted / 3) * 50}%`, width: `${(Math.abs(r.weighted) / 3) * 50}%`, background: r.weighted > 0 ? UP : DOWN, transformOrigin: r.weighted > 0 ? "left" : "right" }} />
              )}
              {r.raw == null && <span className="absolute inset-0 text-center text-[10px] leading-3 text-white/35">no data</span>}
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------ Money and Macro views

export function MoneyCard({ s }: { s: BtcSnapshot }) {
  const money = s.scorecard.lines.find((l) => l.key === "money")!;
  const word = (d: number | null | undefined) => (d == null ? "No data" : d > 0 ? "Adding" : d < 0 ? "Reducing" : "Small flow");
  return (
    <Panel title={`Money and holder balance · ${money.word}`} sub="ETF 7-day flow per session, long-term holder supply over 30 days, companies and stablecoins.">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="ETFs, 7 days" value={s.etf ? usdBig(s.etf.sum7) : "n/a"} sub={s.etf ? `${word(money.dirs?.etfs)} · 30d ${usdBig(s.etf.sum30)}` : "needs the SoSoValue key"} />
        <Stat label="Long-term holders, 30d" value={btc(s.lth.delta30)} sub={`${word(money.dirs?.lth)} · supply ${Math.round((s.lth.supply ?? 0) / 1e3).toLocaleString("en-US")}K BTC`} />
        <Stat label="Companies, 30d" value="n/a" sub="no free feed" />
        <Stat label="Stablecoins, 30d" value={pct(s.stablecoins?.change30d, 2)} sub={`${word(money.dirs?.stablecoins)} · ${usdBig(s.stablecoins?.total)}`} />
      </div>
      {s.etf && (
        <>
          <div className="mt-4 text-[12px] text-white/45">ETF daily net flow</div>
          <Bars pts={s.etf.daily.map((d) => ({ date: d.date, v: d.net }))} />
        </>
      )}
      {s.stablecoins && (
        <>
          <div className="mt-4 text-[12px] text-white/45">USDT + USDC supply, 1 year</div>
          <LineChart series={[{ pts: s.stablecoins.series, color: YELLOW }]} fmt={(n) => usdBig(n)} h={120} />
        </>
      )}
      <p className="mt-3 text-[12px] text-white/45">
        LTH 30d change and phase ({s.lth.phase ?? "n/a"}) come from raw on-chain supply, which also counts coins moved between one owner's own wallets, so the 30-day size can read large. LTH loss sent: 30d avg {usdBig(s.lth.loss30)} vs prior {usdBig(s.lth.lossPrior)} ({pct(s.lth.lossChangePct, 0)}).
      </p>
    </Panel>
  );
}

function Bars({ pts }: { pts: Pt[] }) {
  const W = 720;
  const H = 120;
  const vals = pts.map((p) => p.v ?? 0);
  const m = Math.max(...vals.map(Math.abs), 1);
  const bw = W / pts.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="rgba(255,255,255,.2)" />
      {vals.map((v, i) => (
        <rect key={i} x={i * bw + 1} width={Math.max(1, bw - 2)} y={v >= 0 ? H / 2 - (v / m) * (H / 2 - 4) : H / 2} height={(Math.abs(v) / m) * (H / 2 - 4)} fill={v >= 0 ? UP : DOWN}>
          <title>{`${pts[i]!.date}: ${usdBig(v)}`}</title>
        </rect>
      ))}
    </svg>
  );
}

export function MacroCard({ s }: { s: BtcSnapshot }) {
  const m = s.macro;
  const line = s.scorecard.lines.find((l) => l.key === "macro")!;
  const dirWord = (d: number | undefined) => (d == null ? "" : d > 0 ? "supports" : d < 0 ? "headwind" : "flat");
  const r = (k: string) => (m.line.ranks[k] == null ? "n/a" : Math.round(m.line.ranks[k]!));
  return (
    <Panel title={`Macro drivers · ${line.word}`} sub="Ranks against the past 4 years, turned so higher helps Bitcoin.">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="US money supply, 1y" value={pct(m.m2yoy, 2)} sub={`rank ${r("m2")} · ${dirWord(m.line.dir.m2)}`} />
        <Stat label="Dollar, 3 months" value={pct(m.dxy3m, 2)} sub={`DXY ${num(m.dxy, 2)} · rank ${r("dxy")} · ${dirWord(m.line.dir.dxy)}`} />
        <Stat label="Net liquidity, 30d" value={m.netLiq30 == null ? "n/a" : `${m.netLiq30 > 0 ? "+" : ""}$${(m.netLiq30 / 1000).toFixed(1)}B`} sub={`level $${((m.netLiq ?? 0) / 1e6).toFixed(3)}T · rank ${r("net_liquidity")}`} />
        <Stat label="Real yield, 10y" value={`${num(m.realYield, 2)}%`} sub={`30d ${m.realYield30 == null ? "n/a" : `${m.realYield30 > 0 ? "+" : ""}${m.realYield30.toFixed(2)}`} · rank ${r("real_yield")}`} />
        <Stat label="Fed balance sheet, 4w" value={pct(m.fed4w, 3)} />
        <Stat label="Curve 10y-2y" value={num(m.curve, 2)} />
        <Stat label="Junk-bond spread" value={`${num(m.hy, 2)}%`} />
        <Stat label="VIX · SOFR-IORB" value={`${num(m.vix, 2)} · ${m.sofrIorb == null ? "n/a" : `${m.sofrIorb.toFixed(0)}bp`}`} />
      </div>
    </Panel>
  );
}

export function LongRunCard({ s }: { s: BtcSnapshot }) {
  const l = s.scorecard.lines.find((x) => x.key === "longRun")!;
  const p = l.pillars ?? {};
  return (
    <Panel title={`Long run · ${l.score ?? "n/a"} ${l.word}`} sub={`0.4 Monetary + 0.3 Network + 0.3 Adoption. ${Math.round((l.coverage ?? 0) * 11)} of 11 inputs live (companies and governments have no free feed).`}>
      <div className="grid grid-cols-3 gap-3">
        {(["monetary", "network", "adoption"] as const).map((k) => (
          <div key={k} className="rounded-lg bg-white/[0.04] p-3">
            <div className="text-[12px] capitalize text-white/55">{k}</div>
            <div className="font-num text-[20px] font-semibold text-white">{p[k] == null ? "n/a" : p[k]!.toFixed(1)}</div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function SourcesCard({ s }: { s: BtcSnapshot }) {
  return (
    <Panel title="Sources and freshness" sub={s.credit}>
      <ul className="space-y-1.5 text-[12px]">
        {s.sources.map((x) => (
          <li key={x.name} className="flex justify-between gap-3">
            <span className="text-white/70">{x.name}{x.required ? "" : " (optional)"}</span>
            <span className={x.late ? "text-down" : "text-white/55"}>{x.lastDay ? day(x.lastDay) : "missing"}{x.late ? " · late" : ""}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
