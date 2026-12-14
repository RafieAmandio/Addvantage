/**
 * Demo mode only: a believable journal history built from real hourly candles at seed time,
 * so dates stay recent whenever it is seeded and MAE/MFE read the same bars the review loads.
 * Each spec picks the side (and, if needed, a later bar) whose real path gives the wanted result.
 */
import { contractSize, exnessRiskPct, plainSymbol } from "@tradevantage/shared/exness";
import type { Candle } from "@tradevantage/shared";
import { journalBars } from "./actions";
import { MAX_RISK, importedRisk, riskTier, wibDate, wibHour, wibWeekday, type Setup, type Trade } from "./lib/journal";

type Want = "win" | "loss" | "early" | "bigloss" | "open";
interface Spec {
  /** Trading days back from the latest one with candles. */
  d: number;
  /** WIB hour, or "next" for the hour after the previous trade closed. */
  h: number | "next";
  sym: string;
  setup: Setup;
  want: Want;
  mistakes?: string[];
  risk?: number;
  /** Stop distance in average hourly ranges (default 2.2); tight stops close fast. */
  rm?: number;
  note: string;
}

const SPECS: Spec[] = [
  { d: 29, h: 14, sym: "EUR/USD", setup: "inverse-level", want: "win", note: "London open retest of the old resistance, clean rejection." },
  { d: 28, h: 20, sym: "XAU/USD", setup: "sfp", want: "win", note: "Swept the Asia high into NY, closed back inside." },
  { d: 27, h: 9, sym: "USD/JPY", setup: "same-way-level", want: "loss", note: "Level held for an hour then gave way." },
  { d: 26, h: 15, sym: "GBP/USD", setup: "gap", want: "win", note: "Gap from the Monday open filled by London lunch." },
  { d: 25, h: 21, sym: "XAU/USD", setup: "inverse-level", want: "loss", mistakes: ["no level"], note: "Took it off a round number, not a real level." },
  { d: 23, h: 14, sym: "EUR/USD", setup: "same-way-level", want: "loss", note: "Stopped on the first push." },
  { d: 22, h: 19, sym: "AUD/USD", setup: "sfp", want: "early", mistakes: ["exited too early"], note: "Closed at 0.7R, it ran to target without me." },
  { d: 21, h: 15, sym: "XAU/USD", setup: "gap-sfp", want: "win", note: "Gap SFP at the weekly open, full size." },
  { d: 20, h: 10, sym: "GBP/USD", setup: "same-way-level", want: "loss", note: "Asia level, thin liquidity." },
  { d: 18, h: 14, sym: "USD/JPY", setup: "inverse-level", want: "win", note: "LHPB from Friday, textbook." },
  { d: 17, h: 20, sym: "EUR/USD", setup: "accumulation", want: "loss", mistakes: ["traded news"], note: "Entered 10 minutes before the data." },
  { d: 16, h: 15, sym: "XAU/USD", setup: "sfp", want: "win", note: "London swept the prior day low and reclaimed." },
  { d: 15, h: 9, sym: "AUD/USD", setup: "same-way-level", want: "loss", note: "Same-way level again, again stopped." },
  { d: 13, h: 14, sym: "GBP/USD", setup: "same-way-level", want: "loss", rm: 0.8, note: "First loss of the day, fine." },
  { d: 13, h: "next", sym: "GBP/USD", setup: "same-way-level", want: "loss", rm: 0.8, mistakes: ["revenge trade"], note: "Back in straight away. Should have walked." },
  { d: 13, h: "next", sym: "EUR/USD", setup: "other", want: "loss", rm: 0.8, mistakes: ["revenge trade", "wrong size"], risk: 2, note: "Doubled down on a correlated pair. Daily limit hit." },
  { d: 11, h: 15, sym: "XAU/USD", setup: "inverse-level", want: "win", note: "Reset day, one trade, done." },
  { d: 10, h: 20, sym: "EUR/USD", setup: "gap", want: "win", note: "NY open gap fill." },
  { d: 9, h: 14, sym: "USD/JPY", setup: "sfp", want: "bigloss", mistakes: ["moved stop"], note: "Moved the stop once. Cost an extra half R." },
  { d: 7, h: 15, sym: "GBP/USD", setup: "inverse-level", want: "early", mistakes: ["exited too early"], note: "Took profit into the first candle against me." },
  { d: 6, h: 21, sym: "XAU/USD", setup: "same-way-level", want: "win", note: "Finally one from this setup." },
  { d: 5, h: 14, sym: "EUR/USD", setup: "sfp", want: "win", note: "Swept the London high, closed back under." },
  { d: 3, h: 10, sym: "AUD/USD", setup: "accumulation", want: "loss", mistakes: ["against daily bias"], note: "Daily was bearish, bought anyway." },
  { d: 2, h: 15, sym: "XAU/USD", setup: "gap-sfp", want: "win", note: "Weekly gap SFP, held to target." },
  { d: 1, h: 20, sym: "GBP/USD", setup: "inverse-level", want: "win", note: "Old support flipped, NY session." },
  { d: 0, h: 14, sym: "EUR/USD", setup: "inverse-level", want: "open", note: "Managing on the hourly." },
  { d: 0, h: 19, sym: "XAU/USD", setup: "sfp", want: "open", note: "Stop under the swept low." },
];

const H = 3_600_000;
const WIB = 7 * H;
const dp = (sym: string) => (sym === "XAU/USD" ? 2 : sym.includes("JPY") ? 3 : 5);
const round = (n: number, sym: string) => Number(n.toFixed(dp(sym)));

/** Walks bars from k: which comes first, the stop (lossMul R away) or the 2R target. */
function walk(bars: Candle[], k: number, buy: boolean, entry: number, risk: number, lossMul: number) {
  const dir = buy ? 1 : -1;
  let early: number | null = null;
  let mae = 0;
  for (let j = k; j < Math.min(bars.length, k + 72); j++) {
    const b = bars[j]!;
    const worst = buy ? b.low : b.high;
    const best = buy ? b.high : b.low;
    mae = Math.max(mae, ((entry - worst) * dir) / risk);
    if (mae >= lossMul) return { res: "loss" as const, j, early, mae };
    if (early === null && (best - entry) * dir >= 0.7 * risk) early = j;
    if ((best - entry) * dir >= 2 * risk) return { res: "win" as const, j, early, mae };
  }
  return { res: "none" as const, j: bars.length - 1, early, mae };
}

function build(s: Spec, bars: Candle[], k0: number, i: number): Trade | null {
  for (let shift = 0; shift < 24; shift++) {
    const k = k0 + shift;
    if (k >= bars.length || k < 24) return null;
    const risk = (bars.slice(k - 24, k).reduce((a, b) => a + b.high - b.low, 0) / 24) * (s.rm ?? 2.2);
    const entry = bars[k]!.open;
    for (const buy of i % 2 ? [false, true] : [true, false]) {
      const w = walk(bars, k, buy, entry, risk, s.want === "bigloss" ? 1.5 : 1);
      // Winners that nearly hit the stop leave the MAE analyser nothing to say, so prefer cleaner ones.
      const ok = s.want === "open" ? w.res === "none" : s.want === "win" || s.want === "early" ? w.res === "win" && w.mae < 0.8 : w.res === "loss";
      if (!ok) continue;
      const dir = buy ? 1 : -1;
      const j = s.want === "early" ? w.early! : w.j;
      const exit = s.want === "open" ? null : entry + dir * risk * (s.want === "win" ? 2 : s.want === "early" ? 0.7 : s.want === "bigloss" ? -1.5 : -1);
      const opened = Date.parse(bars[k]!.time) + 5 * 60_000;
      const closed = Date.parse(bars[j]!.time) + 45 * 60_000;
      const at = new Date(opened).toISOString();
      return {
        id: crypto.randomUUID(),
        symbol: s.sym,
        side: buy ? "buy" : "sell",
        setup: s.setup,
        timeframe: s.setup === "gap" || s.setup === "gap-sfp" ? "1D" : "1H",
        status: s.want === "open" ? "open" : "closed",
        entry: round(entry, s.sym),
        stop: round(entry - dir * risk, s.sym),
        target: round(entry + dir * 2 * risk, s.sym),
        exit: exit === null ? null : round(exit, s.sym),
        size: null,
        riskPct: s.risk ?? Math.min(riskTier(s.setup), MAX_RISK),
        openedAt: at,
        closedAt: s.want === "open" ? null : new Date(closed).toISOString(),
        followedPlan: s.want === "open" ? null : !s.mistakes?.length,
        mistakes: s.mistakes ?? [],
        notes: s.note,
        screenshotUrl: null,
        createdAt: at,
        updatedAt: s.want === "open" ? at : new Date(closed).toISOString(),
      };
    }
  }
  return null;
}

/** About 25 closed and 2 open trades over the last six weeks. Empty if no candles came back. */
export async function seedDemoTrades(): Promise<Trade[]> {
  const from = new Date(Date.now() - 50 * 24 * H).toISOString();
  const syms = [...new Set(SPECS.map((s) => s.sym))];
  const bars = new Map(await Promise.all(syms.map(async (s) => [s, (await journalBars(s, from)).hourly] as const)));
  const out: Trade[] = [];
  let prevClose = 0;
  SPECS.forEach((s, i) => {
    const hourly = bars.get(s.sym) ?? [];
    const days = [...new Set(hourly.map((b) => wibDate(Date.parse(b.time))))].filter((d) => wibWeekday(Date.parse(`${d}T12:00:00Z`) - WIB) < 5);
    const day = days.at(-1 - s.d);
    if (!day) return;
    const k0 =
      s.h === "next"
        ? hourly.findIndex((b) => Date.parse(b.time) > prevClose)
        : hourly.findIndex((b) => wibDate(Date.parse(b.time)) === day && wibHour(Date.parse(b.time)) >= (s.h as number));
    const t = k0 < 0 ? null : build(s, hourly, k0, i);
    if (!t) return;
    out.push(t);
    prevClose = Date.parse(t.closedAt ?? t.openedAt);
  });
  return out.reverse();
}

// ── BingX import (demo) ─────────────────────────────────────────────

/** [days ago, WIB hour, market, side, entry, exit, size, hours held, stop already added] */
type BxSpec = [number, number, string, "buy" | "sell", number, number, number, number, number?];
const BX: BxSpec[] = [
  [27, 15, "BTC/USDT", "buy", 96412.3, 97890.1, 0.05, 9],
  [26, 21, "ETH/USDT", "sell", 3712.45, 3654.2, 1.2, 5],
  [25, 9, "SOL/USDT", "buy", 187.62, 183.11, 20, 14],
  [24, 20, "BTC/USDT", "sell", 98120.5, 98884.7, 0.08, 3, 98950.5],
  [22, 14, "XRP/USDT", "buy", 2.3418, 2.4102, 2500, 22],
  [21, 16, "DOGE/USDT", "buy", 0.21374, 0.20611, 18000, 6],
  [20, 22, "ETH/USDT", "buy", 3598.7, 3671.35, 1.5, 11],
  [18, 15, "BNB/USDT", "sell", 702.4, 688.15, 4, 7],
  [17, 10, "BTC/USDT", "buy", 97350.0, 96720.4, 0.25, 4, 96510.0],
  [16, 20, "SOL/USDT", "sell", 192.04, 186.77, 25, 16],
  [14, 14, "LINK/USDT", "buy", 19.874, 20.612, 150, 26],
  [13, 21, "BTC/USDT", "buy", 99015.2, 98310.6, 0.06, 2],
  [12, 15, "ETH/USDT", "sell", 3755.1, 3790.85, 1, 8],
  [10, 9, "XRP/USDT", "sell", 2.4587, 2.3974, 3000, 19],
  [9, 20, "SOL/USDT", "buy", 181.35, 189.92, 18, 30],
  [7, 15, "BTC/USDT", "sell", 101240.8, 100155.3, 0.07, 12],
  [6, 21, "DOGE/USDT", "sell", 0.22918, 0.23347, 15000, 4],
  [4, 14, "ETH/USDT", "buy", 3810.2, 3888.45, 1.3, 18],
  [3, 10, "BTC/USDT", "buy", 102118.4, 101402.9, 0.25, 6],
  [1, 20, "SOL/USDT", "buy", 196.48, 201.15, 22, 9],
];

/**
 * About 20 closed trades as a BingX sync would land them: exchange prices, size, PnL and fees, no stop.
 * Two already carry a stop the member added; one of those risked more than 2%.
 */
export function bingxDemoTrades(equity: number, now = Date.now()): Trade[] {
  const day0 = Date.UTC(new Date(now + WIB).getUTCFullYear(), new Date(now + WIB).getUTCMonth(), new Date(now + WIB).getUTCDate()) - WIB;
  return BX.flatMap(([d, h, symbol, side, entry, exit, size, held, stop], i) => {
    const opened = day0 - d * 24 * H + h * H + 7 * 60_000 + i * 60_000;
    const closed = opened + held * H;
    if (closed > now) return [];
    const dir = side === "buy" ? 1 : -1;
    const fees = Number(((entry + exit) * size * 0.0005).toFixed(4));
    const at = new Date(opened).toISOString();
    return [{
      id: `bx-${i}`,
      symbol,
      side,
      setup: stop ? "sfp" : "other",
      timeframe: "other",
      status: "closed",
      entry,
      stop: stop ?? null,
      target: null,
      exit,
      size,
      riskPct: stop ? importedRisk(size, entry, stop, equity) : null,
      openedAt: at,
      closedAt: new Date(closed).toISOString(),
      followedPlan: stop ? i !== 8 : null,
      mistakes: i === 8 ? ["wrong size"] : [],
      notes: "",
      screenshotUrl: null,
      createdAt: at,
      updatedAt: new Date(closed).toISOString(),
      source: "bingx",
      externalId: `18${String(4170000000000000 + i * 7919)}`,
      pnl: Number(((exit - entry) * dir * size - fees).toFixed(4)),
      fees,
    } satisfies Trade];
  });
}

// ── Exness import (demo) ────────────────────────────────────────────

/** [days ago, WIB hour, symbol as MT5 prints it, side, entry, exit, lots, hours held, stop on the position] */
type ExSpec = [number, number, string, "buy" | "sell", number, number, number, number, number | null];
const EX: ExSpec[] = [
  [19, 15, "XAUUSDm", "buy", 4188.415, 4203.92, 0.1, 6, 4176.415],
  [16, 20, "EURUSDm", "sell", 1.09182, 1.08911, 0.5, 9, 1.09382],
  [13, 14, "XAUUSDm", "sell", 4231.06, 4246.55, 0.2, 3, 4243.06],
  [11, 21, "GBPUSDm", "buy", 1.27455, 1.27801, 0.4, 12, null],
  [8, 15, "USDJPYm", "sell", 155.842, 155.117, 0.6, 18, 156.242],
  [5, 20, "XAUUSDm", "buy", 4199.87, 4180.36, 0.15, 2, 4186.87],
  [2, 14, "EURUSDm", "buy", 1.08422, 1.08761, 0.8, 7, 1.08222],
];

/** Closed positions as an MT5 report upload lands them: lots, the stop set on the platform, net profit. One risked over 2%. */
export function exnessDemoTrades(equity: number, now = Date.now()): Trade[] {
  const day0 = Date.UTC(new Date(now + WIB).getUTCFullYear(), new Date(now + WIB).getUTCMonth(), new Date(now + WIB).getUTCDate()) - WIB;
  return EX.flatMap(([d, h, raw, side, entry, exit, lots, held, stop], i) => {
    const opened = day0 - d * 24 * H + h * H + 3 * 60_000 + i * 60_000;
    const closed = opened + held * H;
    if (closed > now) return [];
    const symbol = plainSymbol(raw);
    const units = contractSize(raw) ?? 0;
    const move = (exit - entry) * (side === "buy" ? 1 : -1) * lots * units;
    const gross = symbol.startsWith("USD") ? move / exit : move;
    const fees = Number((lots * 7).toFixed(2));
    const at = new Date(opened).toISOString();
    return [{
      id: `ex-${i}`,
      symbol,
      side,
      setup: "other",
      timeframe: "other",
      status: "closed",
      entry,
      stop,
      target: null,
      exit,
      size: lots,
      riskPct: stop === null ? null : exnessRiskPct(raw, lots, entry, stop, equity),
      openedAt: at,
      closedAt: new Date(closed).toISOString(),
      followedPlan: null,
      mistakes: [],
      notes: "",
      screenshotUrl: null,
      createdAt: at,
      updatedAt: new Date(closed).toISOString(),
      source: "exness",
      externalId: String(512_000_400 + i * 37),
      pnl: Number((gross - fees).toFixed(2)),
      fees,
    } satisfies Trade];
  });
}
