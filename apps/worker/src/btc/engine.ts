import type { Col, Fetched } from "./sources";
import { dayMs, iso } from "./sources";

/**
 * Bitcoin cycle desk engine. Pure functions over the daily series; every rule
 * follows the CryptoWatch methodology as written up in the vault SPEC
 * (Sources/Research/CryptoWatch 2026-12-14/SPEC.md). Rules the docs leave
 * vague are marked `vague:` with the stand-in used.
 */

const DAY = 86_400_000;
export const HALVINGS = ["2012-11-28", "2016-07-09", "2020-05-11", "2024-04-20", "2028-04-17"];
const CW_RANK_START = "2012-11-01";

// ---------------------------------------------------------------- helpers

const fin = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
export const r = (v: number | null | undefined, d = 4) => (fin(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const quantile = (xs: number[], q: number) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  return s[lo]! + (s[Math.min(lo + 1, s.length - 1)]! - s[lo]!) * (pos - lo);
};
/** Share of window values strictly below x (CW Risk). */
export const rankStrict = (w: number[], x: number) => w.filter((v) => v < x).length / w.length;
/** Share of window values at or below x (Macro). */
const rankLe = (w: number[], x: number) => w.filter((v) => v <= x).length / w.length;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** Piecewise-linear heat curve, flat beyond the ends. */
const curve = (pts: [number, number][], x: number) => {
  if (x <= pts[0]![0]) return pts[0]![1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i]!;
    const [x0, y0] = pts[i - 1]!;
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return pts.at(-1)![1];
};
const daysBetween = (a: string, b: string) => Math.round((dayMs(b) - dayMs(a)) / DAY);

type Obs = { date: string; v: number };
/** Last observation on or before `date`. */
function asOf(arr: Obs[] | undefined, date: string): Obs | null {
  if (!arr?.length) return null;
  let lo = 0;
  let hi = arr.length - 1;
  let best = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (arr[m]!.date <= date) {
      best = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  return best >= 0 ? arr[best]! : null;
}
const shift = (date: string, days: number) => iso(dayMs(date) + days * DAY);

// ---------------------------------------------------------------- context

export interface Ctx {
  dates: string[];
  s: Record<string, Col>;
  idx: Map<string, number>;
  /** Wilder RSI(14) state per completed Sunday week. */
  weeks: { end: number; close: number; rsi: number | null; ag: number; al: number }[];
  weekOf: Int32Array;
  sma1400: Col;
  dist200w: Col;
  f: Fetched;
  fundingDaily: Obs[];
  skewDaily: Obs[];
  oiDaily: Obs[];
  netLiq: Obs[];
}

function sma(c: Col, n: number): Col {
  const out: Col = new Array(c.length).fill(null);
  let sum = 0;
  let cnt = 0;
  for (let i = 0; i < c.length; i++) {
    const v = c[i];
    if (fin(v)) { sum += v; cnt++; }
    if (i >= n) { const o = c[i - n]; if (fin(o)) { sum -= o; cnt--; } }
    if (i >= n - 1 && cnt === n) out[i] = sum / n;
  }
  return out;
}

export function buildCtx(f: Fetched, history: { funding?: Obs[]; skew?: Obs[]; oi?: Obs[] } = {}): Ctx {
  const { dates, s } = f.daily;
  const idx = new Map(dates.map((d, i) => [d, i]));
  const close = s.close!;
  // Weeks end Sunday (UTC). getUTCDay 0 = Sunday.
  const weekOf = new Int32Array(dates.length);
  const weeks: Ctx["weeks"] = [];
  let ag = 0;
  let al = 0;
  const closesW: number[] = [];
  for (let i = 0; i < dates.length; i++) {
    weekOf[i] = weeks.length;
    if (new Date(dayMs(dates[i]!)).getUTCDay() === 0 && fin(close[i])) {
      const c = close[i]!;
      closesW.push(c);
      const n = closesW.length;
      let rsi: number | null = null;
      if (n === 15) {
        let g = 0;
        let l = 0;
        for (let k = 1; k < 15; k++) { const ch = closesW[k]! - closesW[k - 1]!; g += Math.max(ch, 0); l += Math.max(-ch, 0); }
        ag = g / 14; al = l / 14;
        rsi = al ? 100 - 100 / (1 + ag / al) : 100;
      } else if (n > 15) {
        const ch = c - closesW[n - 2]!;
        ag = (ag * 13 + Math.max(ch, 0)) / 14; al = (al * 13 + Math.max(-ch, 0)) / 14;
        rsi = al ? 100 - 100 / (1 + ag / al) : 100;
      }
      weeks.push({ end: i, close: c, rsi, ag, al });
    }
  }
  const sma1400 = sma(close, 1400);
  const dist200w = close.map((c, i) => (fin(c) && fin(sma1400[i]) ? c / sma1400[i]! - 1 : null));

  // Net liquidity on WALCL dates: WALCL - TGA - RRP ($M; RRP is $B).
  const netLiq: Obs[] = (f.fred.WALCL ?? []).flatMap((w) => {
    const tga = asOf(f.fred.WTREGEN, w.date);
    const rrp = asOf(f.fred.RRPONTSYD, w.date);
    return tga && rrp ? [{ date: w.date, v: w.v - tga.v - rrp.v * 1000 }] : [];
  });

  return {
    dates, s, idx, weeks, weekOf, sma1400, dist200w, f, netLiq,
    fundingDaily: history.funding ?? [],
    skewDaily: history.skew ?? [],
    oiDaily: history.oi ?? [],
  };
}

const v = (c: Ctx, name: string, t: number) => {
  const x = c.s[name]?.[t];
  return fin(x) ? x : null;
};
/** Series value `days` back, walking back up to 3 days for a gap. */
const back = (c: Ctx, name: string, t: number, days: number) => {
  for (let k = 0; k <= 3; k++) { const x = v(c, name, t - days - k); if (x !== null) return x; }
  return null;
};
const windowVals = (c: Ctx, col: Col, from: number, to: number) => {
  const out: number[] = [];
  for (let i = Math.max(0, from); i <= to; i++) { const x = col[i]; if (fin(x)) out.push(x); }
  return out;
};
const sumAddr = (c: Ctx, t: number) => {
  const a = v(c, "balance_1k_to_10k_btc_address_count", t);
  const b = v(c, "balance_10k_to_100k_btc_address_count", t);
  const d = v(c, "balance_over_100k_btc_address_count", t);
  return a !== null && b !== null && d !== null ? a + b + d : null;
};
const meanBack = (c: Ctx, name: string, t: number, n: number) => {
  const xs = windowVals(c, c.s[name]!, t - n + 1, t);
  return xs.length === n ? mean(xs) : null;
};

// ---------------------------------------------------------------- weekly RSI and CW Risk (SPEC 1.11)

/** Weekly RSI with the current partial week closed at day t. Returns the value and the last 105 weekly values. */
export function weeklyRsi(c: Ctx, t: number): { now: number | null; window: number[] } {
  const close = v(c, "close", t);
  if (close === null) return { now: null, window: [] };
  // weekOf[t] = Sunday weeks finished before t's week; t's week closes at t (partial unless t is Sunday).
  const completed = c.weeks.slice(0, c.weekOf[t]!);
  const prev = completed.at(-1);
  if (!prev || prev.rsi === null) return { now: null, window: [] };
  const ch = close - prev.close;
  const ag = (prev.ag * 13 + Math.max(ch, 0)) / 14;
  const al = (prev.al * 13 + Math.max(-ch, 0)) / 14;
  const now = al ? 100 - 100 / (1 + ag / al) : 100;
  const hist = completed.map((w) => w.rsi).filter(fin).slice(-104);
  return { now, window: [...hist, now] };
}

export function cwRisk(c: Ctx, t: number) {
  const w = weeklyRsi(c, t);
  const firstDist = c.dist200w.findIndex(fin);
  const dist = c.dist200w[t];
  const rStart = c.idx.get(CW_RANK_START) ?? 0;
  const z = v(c, "mvrv_z", t);
  const pu = v(c, "puell_multiple", t);
  const parts = {
    weekly_rsi: w.now !== null && w.window.length >= 50 ? rankStrict(w.window, w.now) : null,
    dist_200w: fin(dist) && firstDist >= 0 ? rankStrict(windowVals(c, c.dist200w, firstDist, t), dist) : null,
    mvrv_z: z !== null ? rankStrict(windowVals(c, c.s.mvrv_z!, rStart, t), z) : null,
    puell: pu !== null ? rankStrict(windowVals(c, c.s.puell_multiple!, rStart, t), pu) : null,
  };
  const half = (a: number | null, b: number | null) => (a !== null && b !== null ? (a + b) / 2 : (a ?? b));
  const price = half(parts.weekly_rsi, parts.dist_200w);
  const onchain = half(parts.mvrv_z, parts.puell);
  const score = price !== null && onchain !== null ? (price + onchain) / 2 : null;
  return { score, price, onchain, parts, weeklyRsi: w.now, dist200w: fin(dist) ? dist : null, sma1400: c.sma1400[t] ?? null };
}

export const riskBand = (x: number) => (x < 0.3 ? "buy" : x < 0.6 ? "hold" : "sell") as "buy" | "hold" | "sell";

/** Confirmed band: the last band to get 5 consecutive closes, held until another band gets 5. */
export function confirmBands(series: { date: string; score: number | null }[]) {
  let confirmed = null as ReturnType<typeof riskBand> | null;
  let since: string | null = null;
  let run = 0;
  let runBand: ReturnType<typeof riskBand> | null = null;
  let runStart = "";
  const out: { date: string; band: ReturnType<typeof riskBand> | null; since: string | null }[] = [];
  for (const p of series) {
    if (p.score === null) { out.push({ date: p.date, band: confirmed, since }); continue; }
    const b = riskBand(p.score);
    if (b === runBand) run++;
    else { runBand = b; run = 1; runStart = p.date; }
    if (run >= 5 && b !== confirmed) { confirmed = b; since = runStart; }
    out.push({ date: p.date, band: confirmed, since });
  }
  return out;
}

// ---------------------------------------------------------------- holders (stand-ins, SPEC part 4 #4 #5)

export function lthState(c: Ctx, t: number) {
  const delta = v(c, "lth_supply_delta_1m", t);
  const sopr7 = meanBack(c, "lth_sopr_24h", t, 7);
  const phaseAt = (k: number) => {
    const d = v(c, "lth_supply_delta_1m", k);
    const s7 = meanBack(c, "lth_sopr_24h", k, 7);
    if (d === null || s7 === null) return null;
    if (d < -10_000) return s7 < 1 ? "capitulation" : "distribution";
    if (d > 10_000) return s7 < 1 ? "accumulating_under_stress" : "accumulating";
    return "flat";
  };
  const phase = phaseAt(t);
  // LTH coins sent to exchanges at a loss: stand-in = LTH realized loss (SPEC #4).
  const loss30 = meanBack(c, "lth_realized_loss_sum_24h", t, 30);
  const lossPrior = meanBack(c, "lth_realized_loss_sum_24h", t - 30, 30);
  const yearAvgs: number[] = [];
  for (let k = t - 364; k <= t; k++) { const m = meanBack(c, "lth_realized_loss_sum_24h", k, 30); if (m !== null) yearAvgs.push(m); }
  const lossMedian = median(yearAvgs);
  const lossRising = loss30 !== null && lossPrior !== null && loss30 >= lossPrior * 1.1;
  const lossEasing = loss30 !== null && lossPrior !== null && loss30 <= lossPrior * 0.9;
  let capWithin90 = false;
  for (let k = t - 90; k < t; k++) if (phaseAt(k) === "capitulation") { capWithin90 = true; break; }
  const capNow = phase === "capitulation";
  const easing = (delta !== null && delta > 10_000) || lossEasing || (capWithin90 && !capNow) || phase === "accumulating";
  const shrinkingAtLoss = delta !== null && delta < -10_000 && sopr7 !== null && sopr7 < 1;
  return {
    supply: v(c, "lth_supply", t), delta30: delta, sopr7, phase, capNow, easing,
    stress: capNow || shrinkingAtLoss,
    loss30, lossPrior, lossMedian: fin(lossMedian) ? lossMedian : null, lossRising,
    lossChangePct: loss30 !== null && lossPrior ? (loss30 / lossPrior - 1) * 100 : null,
    accumulating: phase === "accumulating" || phase === "accumulating_under_stress",
  };
}

// ---------------------------------------------------------------- ETF (SoSoValue), sessions only

export function etfState(c: Ctx, date: string) {
  const rows = c.f.etf?.daily.filter((d) => d.date <= date) ?? [];
  if (rows.length < 30) return null;
  const last7 = rows.slice(-7);
  // 7d = trading sessions in the last 7 calendar days.
  const recent = rows.filter((d) => daysBetween(d.date, date) < 7);
  const avg7 = mean(recent.map((d) => d.net));
  const sum7 = recent.reduce((a, b) => a + b.net, 0);
  const sum30 = rows.filter((d) => daysBetween(d.date, date) < 30).reduce((a, b) => a + b.net, 0);
  const absMean30 = (end: number) => mean(rows.slice(Math.max(0, end - 30), end).map((d) => Math.abs(d.net)));
  const act = absMean30(rows.length);
  let peak = 0;
  for (let k = Math.max(30, rows.length - 180); k <= rows.length; k++) peak = Math.max(peak, absMean30(k));
  let outStreak = 0;
  for (let k = rows.length - 1; k >= 0 && rows[k]!.net < 0; k--) outStreak++;
  const year = rows.slice(-252).map((_, k, a) => a.slice(Math.max(0, k - 4), k + 1)).map((g) => mean(g.map((d) => d.net)));
  return {
    avg7, sum7, sum30, sessions7: recent.length, activity: act, activityPct: peak ? (act / peak) * 100 : null,
    outStreak, last: rows.at(-1)!, daily: rows.slice(-60), last7,
    p80: quantile(year, 0.8), p20: quantile(year, 0.2), yearAvgs: year,
  };
}

// ---------------------------------------------------------------- options (live + stored history)

function skewHistory(c: Ctx, date: string) {
  const xs = c.skewDaily.filter((d) => d.date <= date);
  // Bad-print filter: drop a print <= 0.05 when the prior week's median is >= 0.12 and at least 0.15 higher.
  return xs.filter((d, k) => {
    const prior = xs.slice(Math.max(0, k - 7), k).map((p) => p.v);
    const med = median(prior);
    return !(d.v <= 0.05 && fin(med) && med >= 0.12 && med - d.v >= 0.15);
  });
}

// ---------------------------------------------------------------- the daily read

export interface DayRead {
  date: string;
  close: number;
  levels: Record<string, number | null>;
  cwRisk: ReturnType<typeof cwRisk>;
  drawdown: { high: number; highDate: string; low: number; lowDate: string; depthPct: number; fromHighPct: number; daysSinceHigh: number; daysSinceLow: number };
  underRpStreak: number;
  lth: ReturnType<typeof lthState>;
  etf: ReturnType<typeof etfState>;
  checks: Record<string, { pass: boolean | null; detail: string }>;
  checksPassed: number;
  recoveryBar: { met: boolean; parts: Record<string, boolean | null> };
  warnings: Record<string, { active: boolean | null; detail: string }>;
  warningsActive: number;
  warningsUnknown: number;
  stage: "Far from lows" | "Nearing lows" | "Low watch" | "Recovering";
  holderSignal: boolean;
  proximity: { score: number; points: number; parts: Record<string, { value: number | null; pts: number; max: number }> };
  deep: { level: "none" | "capitulation" | "deep"; met: number; rows: { key: string; value: number | null; line: number; met: boolean; levelPrice: number | null }[] };
  top: ReturnType<typeof topSignals>;
  trend: { bars: Record<string, boolean>; word: string };
  halvingDay: number;
  clocks: { fromHigh: number; from2022Low: number; halvingDay: number; avgBear: number; lowWindow: [number, number] };
}

export function readDay(c: Ctx, t: number): DayRead | null {
  const date = c.dates[t]!;
  const close = v(c, "close", t);
  const rp = v(c, "realized_price", t);
  const sth = v(c, "sth_realized_price", t);
  const tmm = v(c, "true_market_mean", t);
  if (close === null || rp === null || sth === null || tmm === null) return null;

  // Cycle high = highest close of the past two years; cycle low = lowest close since it.
  let hi = -Infinity;
  let hiT = t;
  for (let k = Math.max(0, t - 730); k <= t; k++) { const x = v(c, "close", k); if (x !== null && x > hi) { hi = x; hiT = k; } }
  let lo = Infinity;
  let loT = t;
  for (let k = hiT; k <= t; k++) { const x = v(c, "close", k); if (x !== null && x < lo) { lo = x; loT = k; } }
  const depthPct = (1 - lo / hi) * 100;
  const fromHighPct = (1 - close / hi) * 100;

  let underRpStreak = 0;
  for (let k = t; k >= 0; k--) {
    const cl = v(c, "close", k);
    const rpk = v(c, "realized_price", k);
    if (cl === null || rpk === null || cl >= rpk) break;
    underRpStreak++;
  }

  const lth = lthState(c, t);
  const etf = etfState(c, date);
  const risk = cwRisk(c, t);

  // Options: live today, stored history for past days.
  const isLast = t === c.dates.length - 1;
  const opt = isLast ? c.f.live.options : undefined;
  const skews = skewHistory(c, date);
  const skewNow = opt?.skew25d1w ?? skews.at(-1)?.v ?? null;
  const pc = opt?.putCall ?? null;
  const funding7 = isLast ? (c.f.live.funding?.avg7d ?? null) : null;

  // ---- recovery checks (SPEC 1.4)
  const etfGate = etf ? etf.avg7 >= -50e6 && (etf.activityPct ?? 0) >= 50 : null;
  const etfSteady = etf ? etf.avg7 >= -50e6 : null;
  const spotFollow = etf
    ? (etf.activityPct ?? 0) >= 50 &&
      ((etf.avg7 > 50e6 && (lth.accumulating || lth.easing)) ||
        (!!etfSteady && lth.accumulating && funding7 !== null && funding7 >= -5 && funding7 <= 25))
    : null;
  const optSplit = pc !== null && skewNow !== null ? (pc < 0.65 && skewNow >= 0.18) || (pc > 1.0 && skewNow <= 0.08) : null;
  const usdK = (x: number) => `$${(x / 1000).toFixed(1)}K`;
  const usdM = (x: number) => `${x < 0 ? "-" : ""}$${(Math.abs(x) / 1e6).toFixed(1)}M`;
  const checks: DayRead["checks"] = {
    lth_capitulation_cool: { pass: lth.phase === null ? null : lth.easing && !(lth.stress && !lth.easing), detail: `Long-term holders in ${lth.phase ?? "an unknown phase"}, their losses ${lth.lossRising ? "rising" : lth.lossChangePct !== null && lth.lossChangePct <= -10 ? "easing" : "flat"}` },
    etf_dual_gate: { pass: etfGate, detail: etf ? `ETF ${usdM(etf.avg7)} a session over 7 days, trading at ${(etf.activityPct ?? 0).toFixed(0)}% of peak` : "ETF flows unavailable" },
    reclaim_sth: { pass: close > sth, detail: `Close ${usdK(close)} vs recent-buyer cost ${usdK(sth)}` },
    reclaim_tmm: { pass: close > tmm, detail: `Close ${usdK(close)} vs true market mean ${usdK(tmm)}` },
    spot_followthrough: { pass: spotFollow, detail: etf ? `ETF ${usdM(etf.avg7)} a session over 7 days, long-term holders ${lth.accumulating ? "buying" : lth.easing ? "selling less" : "neither buying nor easing"}` : "ETF flows unavailable" },
    options_dual_resolve: { pass: optSplit === null ? null : !optSplit && skewNow! < 0.18, detail: pc !== null ? `Put/call ${pc.toFixed(2)}, 1-week crash premium ${skewNow === null ? "n/a" : `${(skewNow * 100).toFixed(1)}%`}` : "Options unavailable" },
  };
  const checksPassed = Object.values(checks).filter((x) => x.pass === true).length;

  // ---- warnings (SPEC 1.5)
  const skewRising5 = (() => {
    if (skews.length < 6) return null;
    const last = skews.slice(-6);
    for (let k = 1; k < 6; k++) if (!(last[k]!.v > last[k - 1]!.v)) return false;
    return true;
  })();
  const w1 =
    (lth.stress && !lth.easing) ||
    (lth.loss30 !== null && lth.lossPrior !== null && lth.lossMedian !== null && lth.loss30 >= lth.lossPrior * 1.1 && lth.loss30 >= lth.lossMedian);
  const warnings: DayRead["warnings"] = {
    lth_stress_reaccelerate: { active: lth.loss30 === null ? null : w1, detail: lth.loss30 !== null ? `Long-term holder losses ${usdM(lth.loss30)} a day over 30 days, ${usdM(lth.lossPrior ?? 0)} before, ${usdM(lth.lossMedian ?? 0)} 1-year median` : "Unavailable" },
    reject_toward_realized: { active: underRpStreak >= 14 && lth.lossRising, detail: `${underRpStreak} closes below realized price; 14 with rising holder losses triggers it` },
    etf_bleed_resumes: { active: etf ? etf.avg7 < -200e6 && etf.outStreak >= 5 : null, detail: etf ? `ETF ${usdM(etf.avg7)} a session over 7 days, ${etf.outStreak} outflow day${etf.outStreak === 1 ? "" : "s"} in a row` : "ETF flows unavailable" },
    options_crash_premium_spike: { active: skewNow === null || skewRising5 === null ? null : skewNow >= 0.18 && skewRising5, detail: skews.length < 6 ? `Collecting crash-premium history (${skews.length} of 6 closes)` : `Crash premium ${((skewNow ?? 0) * 100).toFixed(1)}%, ${skewRising5 ? "rising 5 closes running" : "not rising 5 closes running"}` },
  };
  const warningsActive = Object.values(warnings).filter((x) => x.active === true).length;
  const warningsUnknown = Object.values(warnings).filter((x) => x.active === null).length;

  const recoveryParts = {
    above_tmm: close > tmm,
    four_checks: checksPassed >= 4,
    reclaim_sth: close > sth,
    drawdown_20: depthPct >= 20,
    no_warnings: warningsActive === 0 && warningsUnknown === 0,
  };
  const recoveryMet = Object.values(recoveryParts).every(Boolean);

  // ---- stage (SPEC 1.6). vague: holder/fund signal list = LTH stress, easing, accumulation, ETF return.
  const etfReturn = etf ? etf.avg7 > 50e6 : false;
  const holderSignal = lth.stress || lth.easing || lth.accumulating || etfReturn;
  let stage: DayRead["stage"];
  const aboveSth = close > sth;
  const aboveTmm = close > tmm;
  if (recoveryMet && holderSignal) stage = "Recovering";
  else if (
    close < rp ||
    (!aboveSth && !aboveTmm && (lth.stress || lth.easing || lth.accumulating)) ||
    aboveSth !== aboveTmm ||
    (aboveSth && aboveTmm && fromHighPct >= 20 && holderSignal && (!recoveryMet || warningsActive > 0))
  ) stage = "Low watch";
  else if (!aboveSth && !aboveTmm && close >= rp && !holderSignal) stage = "Nearing lows";
  else stage = "Far from lows";

  const halvingDay = daysSinceHalving(date);
  const prox = proximity(c, t, close, rp, underRpStreak, risk.weeklyRsi, risk.dist200w, halvingDay);
  const deep = deepChecks(c, t, close, rp);
  const top = topSignals(c, t, close);
  const trend = trendBars(c, t, close, rp, hi);

  return {
    date, close,
    levels: {
      realized: rp, sth, lth: v(c, "lth_realized_price", t), tmm, cvdd: v(c, "cvdd", t), balanced: v(c, "balanced_price", t),
      terminal: v(c, "terminal_price", t), sma200w: c.sma1400[t] ?? null,
      sma200d: smaAt(c, t, 200), sma1460: smaAt(c, t, 1460), sma2100: smaAt(c, t, 2100), sma2450: smaAt(c, t, 2450),
    },
    cwRisk: risk,
    drawdown: { high: hi, highDate: c.dates[hiT]!, low: lo, lowDate: c.dates[loT]!, depthPct, fromHighPct, daysSinceHigh: t - hiT, daysSinceLow: t - loT },
    underRpStreak, lth, etf, checks, checksPassed,
    recoveryBar: { met: recoveryMet, parts: recoveryParts },
    warnings, warningsActive, warningsUnknown, stage, holderSignal,
    proximity: prox, deep, top, trend, halvingDay,
    clocks: { fromHigh: t - hiT, from2022Low: daysBetween("2022-11-21", date), halvingDay, avgBear: 383, lowWindow: [1400, 1500] },
  };
}

function smaAt(c: Ctx, t: number, n: number) {
  const xs = windowVals(c, c.s.close!, t - n + 1, t);
  return xs.length === n ? mean(xs) : null;
}

export function daysSinceHalving(date: string) {
  const h = [...HALVINGS].reverse().find((d) => d <= date) ?? HALVINGS[0]!;
  return daysBetween(h, date);
}

// ---------------------------------------------------------------- bottom proximity (SPEC 1.8)

function proximity(c: Ctx, t: number, close: number, rp: number, underRp: number, wrsi: number | null, dist200: number | null, hday: number) {
  const parts: Record<string, { value: number | null; pts: number; max: number }> = {};
  const add = (k: string, value: number | null, pts: number, max: number) => { parts[k] = { value, pts, max }; };
  const mvrv = v(c, "mvrv", t);
  add("mvrv", mvrv, mvrv === null ? 0 : mvrv < 1 ? 11 : mvrv < 1.5 ? 5.5 : 0, 11);
  const nupl = v(c, "nupl", t);
  add("nupl", nupl, nupl === null ? 0 : nupl < -0.15 ? 10 : nupl < 0.25 ? 5 : 0, 10);
  const pu = v(c, "puell_multiple", t);
  add("puell", pu, pu === null ? 0 : pu < 0.5 ? 10 : pu < 0.8 ? 5 : 0, 10);
  const sip = v(c, "supply_in_profit_share", t);
  add("supply_in_profit", sip, sip === null ? 0 : sip < 45 ? 9 : sip < 65 ? 4.5 : 0, 9);
  const ls7 = meanBack(c, "lth_sopr_24h", t, 7);
  add("lth_sopr_7d", ls7, ls7 === null ? 0 : ls7 < 0.8 ? 7 : ls7 < 1.05 ? 3.5 : 0, 7);
  const sn = v(c, "sth_nupl", t);
  add("sth_nupl", sn, sn === null ? 0 : sn < -0.15 ? 5 : sn < 0.05 ? 2.5 : 0, 5);
  add("closes_under_rp", underRp, close < rp ? (underRp >= 14 ? 8 : 4) : 0, 8);
  const rib = ribbon(c, t);
  add("hash_ribbon", rib.ratio, rib.ratio === null ? 0 : rib.above && rib.crossUpWithin120 ? 6 : !rib.above ? 3 : 0, 6);
  const a = sumAddr(c, t);
  const a30 = (() => { for (let k = 0; k <= 3; k++) { const x = sumAddr(c, t - 30 - k); if (x !== null) return x; } return null; })();
  const ad = a !== null && a30 !== null ? a - a30 : null;
  add("addresses_1k_plus", ad, ad === null ? 0 : ad >= 10 ? 5 : ad > 0 ? 2.5 : 0, 5);
  add("weekly_rsi", wrsi, wrsi === null ? 0 : wrsi < 30 ? 5 : wrsi < 40 ? 2.5 : 0, 5);
  add("halving_day", hday, hday >= 900 && hday < 1100 ? 15 : hday >= 1100 ? 12 : hday >= 700 ? 10 : hday >= 560 ? 5 : 0, 15);
  const d = dist200 === null ? null : dist200 * 100;
  add("vs_200w", d, d === null ? 0 : d < -20 ? 5 : d < -5 ? 4 : d <= 10 ? 3 : 0, 5);
  const points = Object.values(parts).reduce((s, p) => s + p.pts, 0);
  const raw = (points * 100) / 96;
  // Under 75 it never rounds up past 74.
  const score = raw < 75 ? Math.min(Math.round(raw * 10) / 10, 74.9) : Math.round(raw * 10) / 10;
  return { score, points, parts };
}

function ribbon(c: Ctx, t: number) {
  const ratioAt = (k: number) => {
    const a = v(c, "hashrate_sma_1m", k);
    const b = v(c, "hashrate_sma_2m", k);
    return a !== null && b ? a / b - 1 : null;
  };
  const ratio = ratioAt(t);
  let crossUpWithin120 = false;
  let lastUp: string | null = null;
  let lastDown: string | null = null;
  for (let k = t; k > Math.max(1, t - 2000); k--) {
    const a = ratioAt(k);
    const b = ratioAt(k - 1);
    if (a === null || b === null) continue;
    if (a > 0 && b <= 0) { lastUp ??= c.dates[k]!; if (t - k <= 120) crossUpWithin120 = true; }
    if (a <= 0 && b > 0) lastDown ??= c.dates[k]!;
    if (lastUp && lastDown) break;
  }
  return { ratio, above: ratio !== null && ratio > 0, crossUpWithin120, lastUp, lastDown };
}

// ---------------------------------------------------------------- deep checks (SPEC 1.9)

function deepChecks(c: Ctx, t: number, close: number, rp: number) {
  // vague: "~8y" window = 2,922 days of daily MVRV.
  const mv = windowVals(c, c.s.mvrv!, t - 2921, t);
  const mvLine = clamp(quantile(mv, 0.05), 0.6, 1.0);
  const mvrv = v(c, "mvrv", t);
  const nupl = v(c, "nupl", t);
  const pu = v(c, "puell_multiple", t);
  const sip = v(c, "supply_in_profit_share", t);
  const sipFrac = sip === null ? null : Math.round(sip) / 100;
  const rows = [
    { key: "mvrv", value: mvrv, line: mvLine, met: mvrv !== null && mvrv <= mvLine, levelPrice: rp * mvLine },
    { key: "nupl", value: nupl, line: -0.15, met: nupl !== null && nupl <= -0.15, levelPrice: rp / 1.15 },
    { key: "puell", value: pu, line: 0.5, met: pu !== null && pu <= 0.5, levelPrice: null },
    { key: "supply_in_profit", value: sipFrac, line: 0.45, met: sipFrac !== null && sipFrac <= 0.45, levelPrice: null },
  ];
  const met = rows.filter((x) => x.met).length;
  const level = close >= rp ? "none" : met >= 3 ? "deep" : "capitulation";
  return { level: level as "none" | "capitulation" | "deep", met, rows };
}

// ---------------------------------------------------------------- top signals (SPEC 1.10)

const TOP_ROWS = [
  { key: "aviv", series: "aviv", classic: 2.0, lo: 0.9, hi: 2.0 },
  { key: "nupl", series: "nupl", classic: 0.55, lo: 0.35, hi: 0.55 },
  { key: "mvrv_z", series: "mvrv_z", classic: 3.0, lo: 1.2, hi: 3.0 },
  { key: "puell", series: "puell_multiple", classic: 4.0, lo: 1.2, hi: 4.0 },
] as const;

function emaWeekly(closes: number[], n: number) {
  const k = 2 / (n + 1);
  let e = closes[0]!;
  for (let i = 1; i < closes.length; i++) e = closes[i]! * k + e * (1 - k);
  return e;
}

export function topSignals(c: Ctx, t: number, close: number) {
  const rows: { key: string; value: number | null; adaptive: number; extreme: number; classic: number; firedAdaptive: boolean; firedExtreme: boolean; eraTop: number | null }[] = [];
  for (const def of TOP_ROWS) {
    const w4 = windowVals(c, c.s[def.series]!, t - 1460, t);
    const adaptive = clamp(quantile(w4, 0.95), def.lo, def.hi);
    const extreme = clamp(quantile(w4, 0.99), adaptive, def.classic * 1.05);
    const x = v(c, def.series, t);
    rows.push({ key: def.key, value: x, adaptive, extreme, classic: def.classic, firedAdaptive: x !== null && x >= adaptive, firedExtreme: x !== null && x >= extreme, eraTop: w4.length ? Math.max(...windowVals(c, c.s[def.series]!, t - 547, t)) : null });
  }
  // Funding: no multi-year free history; adaptive line at its floor (20%), extreme at the classic (54%).
  const fund = t === c.dates.length - 1 ? (c.f.live.funding?.avg7d ?? null) : null;
  rows.push({ key: "funding", value: fund, adaptive: 20, extreme: 54, classic: 54, firedAdaptive: fund !== null && fund >= 20, firedExtreme: fund !== null && fund >= 54, eraTop: null });

  // Weekly MA stack: last completed weekly close above 20w, 50w, 100w EMA and 200w SMA.
  const wk = c.weeks.filter((w) => w.end <= t).map((w) => w.close);
  const lastW = wk.at(-1) ?? close;
  const stack = wk.length >= 200
    ? [emaWeekly(wk.slice(-400), 20), emaWeekly(wk.slice(-400), 50), emaWeekly(wk.slice(-400), 100), mean(wk.slice(-200))].filter((m) => lastW > m).length
    : 0;

  // Cycle exhaustion: within 5% of the trailing-year high and 3 of 5 readings rolled over.
  const yearHigh = Math.max(...windowVals(c, c.s.close!, t - 364, t));
  const rolled = TOP_ROWS.filter((def) => {
    const col = c.s[def.series]!;
    const w4 = windowVals(c, col, t - 1460, t);
    const recent = windowVals(c, col, t - 547, t);
    if (!recent.length) return false;
    const peak = Math.max(...recent);
    const peakRank = rankLe(w4, peak);
    const x = v(c, def.series, t);
    return x !== null && peakRank >= 0.95 && (peakRank - rankLe(w4, x) >= 0.1 || x <= peak * 0.85);
  }).length;
  const exhaustion = close >= yearHigh * 0.95 && rolled >= 3;

  const adaptive = rows.filter((x) => x.firedAdaptive).length;
  const extreme = rows.filter((x) => x.firedExtreme).length;
  const total = adaptive + (stack === 4 ? 1 : 0) + (exhaustion ? 1 : 0);
  const stage =
    total >= 5 || (extreme >= 3 && adaptive >= 3) ? "Strong"
    : adaptive >= 3 || total >= 4 || (extreme >= 2 && adaptive >= 2) || (exhaustion && total >= 2) ? "Active"
    : total >= 1 ? "Watch" : "None";
  return { rows, maStack: stack, exhaustion, fired: total, of: 7, stage: stage as "None" | "Watch" | "Active" | "Strong" };
}

// ---------------------------------------------------------------- trend bars and phase votes (SPEC 1.6, 1.7)

function trendBars(c: Ctx, t: number, close: number, rp: number, hi2y: number) {
  const z = v(c, "mvrv_z", t);
  const fall = (close / hi2y - 1) * 100;
  const bars = {
    falling: fall <= -20 && fall >= -90,
    basing: close / rp >= 0.9 && close / rp <= 1.8,
    rising: z !== null && z >= 1.5 && z <= 5,
    topping: z !== null && z >= 2.5 && z <= 5,
  };
  // vague: order when two bars overlap. Topping first, then Rising, Basing, Falling.
  const word = bars.topping ? "Topping" : bars.rising ? "Rising" : bars.basing ? "Basing" : bars.falling ? "Falling" : "Neutral";
  return { bars, word };
}

/** vague: phase engine weights are unpublished; each voter step counts 1 point. */
export function phaseVotes(c: Ctx, t: number, d: DayRead) {
  const votes = { Capitulation: 0, Accumulation: 0, Markup: 0, Distribution: 0 };
  const z = v(c, "mvrv_z", t);
  const nupl = v(c, "nupl", t);
  const aviv = v(c, "aviv", t);
  const pu = v(c, "puell_multiple", t);
  const ls = meanBack(c, "lth_sopr_24h", t, 7);
  const w = d.cwRisk.weeklyRsi;
  const fall = d.drawdown.fromHighPct;
  const vote = (x: number | null, steps: number[], phases: (keyof typeof votes)[]) => {
    if (x === null) return;
    let k = 0;
    while (k < steps.length && x >= steps[k]!) k++;
    votes[phases[Math.min(k, phases.length - 1)]!]++;
  };
  vote(z, [0, 1.5, 3], ["Capitulation", "Accumulation", "Markup", "Distribution"]);
  vote(nupl, [0, 0.25, 0.5], ["Capitulation", "Accumulation", "Markup", "Distribution"]);
  vote(aviv, [0.75, 1.5, 2.5], ["Capitulation", "Accumulation", "Markup", "Distribution"]);
  vote(-fall, [-55, -30, -15], ["Capitulation", "Accumulation", "Markup", "Distribution"]);
  vote(w, [30, 45, 65], ["Capitulation", "Accumulation", "Markup", "Distribution"]);
  vote(pu, [0.5, 0.8, 2.0], ["Capitulation", "Accumulation", "Markup", "Distribution"]);
  vote(ls, [0.95, 1.1, 1.3], ["Capitulation", "Accumulation", "Markup", "Distribution"]);
  const hd = d.halvingDay;
  votes[hd < 400 ? "Markup" : hd < 560 ? "Distribution" : hd < 900 ? "Capitulation" : "Accumulation"]++;
  if (d.proximity.parts.hash_ribbon!.value !== null && d.proximity.parts.hash_ribbon!.value < 0) votes.Capitulation++;
  if ((d.proximity.parts.addresses_1k_plus!.value ?? 0) >= 10) votes.Accumulation++;
  const total = Object.values(votes).reduce((a, b) => a + b, 0);
  const lead = (Object.entries(votes) as [keyof typeof votes, number][]).sort((a, b) => b[1] - a[1])[0]!;
  return { votes, phase: lead[0], share: total ? (lead[1] / total) * 100 : 0 };
}

// ---------------------------------------------------------------- macro and scorecard (SPEC 1.12)

export function macroReads(c: Ctx, date: string) {
  const F = c.f.fred;
  const m2 = asOf(F.M2SL, date);
  const m2y = m2 ? asOf(F.M2SL, shift(m2.date, -365)) : null;
  const m2yoy = m2 && m2y ? (m2.v / m2y.v - 1) * 100 : null;
  const walclArr = F.WALCL ?? [];
  const wl = asOf(walclArr, date);
  const wlIdx = wl ? walclArr.indexOf(wl) : -1;
  const fed4w = wlIdx >= 4 ? (walclArr[wlIdx]!.v / walclArr[wlIdx - 4]!.v - 1) * 100 : null;
  const ry = asOf(F.DFII10, date);
  const ry30 = ry ? asOf(F.DFII10, shift(ry.date, -30)) : null;
  const nl = asOf(c.netLiq, date);
  const nl30 = nl ? asOf(c.netLiq, shift(nl.date, -30)) : null;
  const dxyArr = [...c.f.dxy.entries()].map(([d, x]) => ({ date: d, v: x })).sort((a, b) => a.date.localeCompare(b.date));
  const dx = asOf(dxyArr, date);
  const dx3 = dx ? asOf(dxyArr, shift(dx.date, -91)) : null;
  const rrp = asOf(F.RRPONTSYD, date);
  const rrp30 = rrp ? asOf(F.RRPONTSYD, shift(rrp.date, -30)) : null;
  const val = (a: Obs[] | undefined) => asOf(a, date);
  return {
    m2yoy, m2Date: m2?.date ?? null,
    fed4w, fedDate: wl?.date ?? null,
    realYield: ry?.v ?? null, realYield30: ry && ry30 ? ry.v - ry30.v : null,
    netLiq: nl?.v ?? null, netLiq30: nl && nl30 ? nl.v - nl30.v : null, netLiqDate: nl?.date ?? null,
    dxy: dx?.v ?? null, dxy3m: dx && dx3 ? (dx.v / dx3.v - 1) * 100 : null,
    rrp: rrp?.v ?? null, rrp30: rrp && rrp30 ? rrp.v - rrp30.v : null,
    curve: val(F.T10Y2Y)?.v ?? null, hy: val(F.BAMLH0A0HYM2)?.v ?? null, vix: val(F.VIXCLS)?.v ?? null,
    sofrIorb: val(F.SOFR) && val(F.IORB) ? (val(F.SOFR)!.v - val(F.IORB)!.v) * 100 : null,
    dxySeries: dxyArr,
  };
}

const wordBands = (x: number) => (x <= 25 ? "Impaired" : x <= 45 ? "Weakening" : x <= 65 ? "Intact" : x <= 85 ? "Strengthening" : "Accelerating");

export function longRun(c: Ctx, t: number, d: DayRead, m: ReturnType<typeof macroReads>) {
  const tri = (x: number | null, up: number, dn: number) => (x === null ? null : x >= up ? 100 : x <= dn ? 0 : 50);
  const monetary = {
    m2: m.m2yoy === null ? null : m.m2yoy > 3 ? 100 : m.m2yoy >= 0 ? 50 : 0,
    fed_bs: tri(m.fed4w, 0.1, -0.1),
    real_yield: m.realYield30 === null ? null : m.realYield30 < -0.1 ? 100 : m.realYield30 > 0.1 ? 0 : 50,
    net_liquidity: m.netLiq30 === null || m.netLiq === null ? null : m.netLiq30 > m.netLiq * 0.005 ? 100 : m.netLiq30 < -m.netLiq * 0.005 ? 0 : 50,
  };
  const rib = ribbon(c, t);
  const diff = v(c, "difficulty", t);
  const diff30 = back(c, "difficulty", t, 30);
  const diffCh = diff !== null && diff30 ? (diff / diff30 - 1) * 100 : null;
  const hr = v(c, "hashrate_sma_1m", t);
  const hrMax = Math.max(...windowVals(c, c.s.hashrate_sma_1m!, 0, t));
  const network = {
    hash_ribbon: rib.ratio === null ? null : rib.above ? (rib.crossUpWithin120 ? 100 : 50) : 0,
    difficulty: tri(diffCh, 2, -2),
    hashrate: hr !== null && hrMax ? 100 - (1 - hr / hrMax) * 100 : null,
  };
  const etfBtc = d.etf ? d.etf.sum30 / d.close : null;
  const flows = { lth: d.lth.delta30, companies: null as number | null, governments: null as number | null, etfs: etfBtc };
  const largest = Math.max(...Object.values(flows).filter(fin).map(Math.abs), 0);
  const flowScore = (x: number | null) => (x === null ? null : Math.abs(x) < largest / 10 || Math.abs(x) < 100 ? 50 : x > 0 ? 100 : 0);
  const adoption = { lth: flowScore(flows.lth), companies: flowScore(flows.companies), governments: flowScore(flows.governments), etfs: flowScore(flows.etfs) };
  const pm = (o: Record<string, number | null>) => { const xs = Object.values(o).filter(fin); return xs.length ? mean(xs) : null; };
  const pillars = { monetary: pm(monetary), network: pm(network), adoption: pm(adoption) };
  const known = [...Object.values(monetary), ...Object.values(network), ...Object.values(adoption)].filter(fin).length;
  const score = pillars.monetary !== null && pillars.network !== null && pillars.adoption !== null
    ? 0.4 * pillars.monetary + 0.3 * pillars.network + 0.3 * pillars.adoption : null;
  return { score, word: score === null ? "No data" : known / 11 < 0.75 ? "Partial data" : wordBands(score), pillars, inputs: { monetary, network, adoption }, coverage: known / 11, diffCh, hashrateBelowRecord: hr !== null ? (1 - hr / hrMax) * 100 : null, ribbon: rib };
}

export function macroLine(c: Ctx, date: string, m: ReturnType<typeof macroReads>) {
  const F = c.f.fred;
  const since = shift(date, -1461);
  const win = (arr: Obs[] | undefined) => (arr ?? []).filter((x) => x.date > since && x.date <= date);
  // Ranks vs past 4y, turned so higher helps, at-or-below.
  const m2s = win(F.M2SL).map((x) => { const y = asOf(F.M2SL, shift(x.date, -365)); return y ? (x.v / y.v - 1) * 100 : null; }).filter(fin);
  const dxs = m.dxySeries.filter((x) => x.date > since && x.date <= date).map((x) => { const y = asOf(m.dxySeries, shift(x.date, -91)); return y ? -(x.v / y.v - 1) * 100 : null; }).filter(fin);
  const nls = win(c.netLiq).map((x) => { const y = asOf(c.netLiq, shift(x.date, -30)); return y ? x.v - y.v : null; }).filter(fin);
  const rys = win(F.DFII10).map((x) => -x.v);
  const ranks = {
    m2: m.m2yoy !== null && m2s.length ? rankLe(m2s, m.m2yoy) * 100 : null,
    dxy: m.dxy3m !== null && dxs.length ? rankLe(dxs, -m.dxy3m) * 100 : null,
    net_liquidity: m.netLiq30 !== null && nls.length ? rankLe(nls, m.netLiq30) * 100 : null,
    real_yield: m.realYield !== null && rys.length ? rankLe(rys, -m.realYield) * 100 : null,
  };
  const dir = {
    m2: m.m2yoy === null ? 0 : m.m2yoy > 3 ? 1 : m.m2yoy < 0 ? -1 : 0,
    dxy: m.dxy3m === null ? 0 : m.dxy3m > 2 ? -1 : m.dxy3m < -2 ? 1 : 0,
    net_liquidity: m.netLiq30 === null || m.netLiq === null ? 0 : Math.abs(m.netLiq30) <= m.netLiq * 0.005 ? 0 : m.netLiq30 > 0 ? 1 : -1,
    real_yield: m.realYield === null ? 0 : m.realYield < 0 ? 1 : m.realYield > 2 ? -1 : 0,
  };
  const sup = Object.values(dir).filter((x) => x > 0).length;
  const head = Object.values(dir).filter((x) => x < 0).length;
  const known = Object.values(ranks).filter(fin);
  return {
    score: known.length ? Math.round(mean(known)) : null,
    word: sup > head ? "Supportive" : head > sup ? "Restrictive" : sup > 0 ? "Mixed" : "Neutral",
    ranks, dir, supportive: sup, headwinds: head,
  };
}

export function moneyLine(c: Ctx, t: number, d: DayRead) {
  const stab = c.f.live.stablecoins;
  // LTH flat bar: 1/10 of the largest 30d move in the prior 365 days.
  const moves = windowVals(c, c.s.lth_supply_delta_1m!, t - 365, t - 1).map(Math.abs);
  const flat = moves.length ? Math.max(...moves) / 10 : 0;
  const lthDir = d.lth.delta30 === null ? null : Math.abs(d.lth.delta30) < flat ? 0 : d.lth.delta30 > 0 ? 1 : -1;
  const etfDir = d.etf ? (d.etf.avg7 > 50e6 ? 1 : d.etf.avg7 < -50e6 ? -1 : 0) : null;
  const stabDir = t === c.dates.length - 1 && stab ? (stab.change30d > 0.5 ? 1 : stab.change30d < -0.5 ? -1 : 0) : null;
  const dirs = { etfs: etfDir, lth: lthDir, companies: null as number | null, stablecoins: stabDir };
  const known = Object.values(dirs).filter((x): x is number => x !== null);
  const sup = known.filter((x) => x > 0).length;
  const head = known.filter((x) => x < 0).length;
  // Companies have no free feed, so ranks are never complete: CW's fallback is a simple count, 50 = balanced.
  const score = known.length ? Math.round(50 + (50 * (sup - head)) / known.length) : null;
  const strongWord = d.etf && d.etf.avg7 > d.etf.p80 ? "sharply " : d.etf && d.etf.avg7 < d.etf.p20 ? "sharply " : "";
  return {
    score, dirs, supportive: sup, headwinds: head, lthFlatBar: flat,
    word: !known.length ? "No data" : sup > head ? "Supportive" : head > sup ? `${strongWord}Weakening`.replace(/^s/, "S") : sup > 0 ? "Split" : "Neutral",
  };
}

export function timingLine(c: Ctx) {
  const f = c.f.live.funding;
  const o = c.f.live.options;
  const fundingDir = f ? (f.avg7d < -5 ? 1 : f.avg7d > 25 ? -1 : 0) : null;
  const optDir = o ? (o.frontIv > o.backIv * 1.05 || o.dvol > 70 ? 1 : o.backIv > o.frontIv * 1.1 || o.dvol < 35 ? -1 : 0) : null;
  const rows = [fundingDir, optDir].filter((x): x is number => x !== null);
  const sup = rows.filter((x) => x > 0).length;
  const cau = rows.filter((x) => x < 0).length;
  const score = rows.length === 2 ? 50 + 25 * (sup - cau) : null;
  const word = score === null ? "No data" : score >= 100 ? "Fear" : score >= 75 ? "Fear side" : score <= 0 ? "Greed" : score <= 25 ? "Greed side" : "Balanced";
  return { score, word, funding: fundingDir, options: optDir };
}

export function cycleWord(d: DayRead) {
  if (d.trend.word === "Topping") return "Late cycle";
  if (d.stage !== "Far from lows") return d.stage;
  return d.trend.word === "Rising" ? "Advancing" : d.trend.word === "Basing" ? "Accumulating" : d.trend.word === "Falling" ? "Low watch" : "Neutral";
}

// ---------------------------------------------------------------- evidence score (SPEC 1.13)

/** vague: halving phase day ranges. Set so the 2024 halving top (day 534) sits in late markup and day 966 in late bear. */
export function halvingPhase(day: number) {
  if (day < 180) return "early markup";
  if (day < 400) return "markup";
  if (day < 560) return "late markup";
  if (day < 640) return "distribution danger";
  if (day < 730) return "early bear";
  if (day < 900) return "mid bear";
  if (day < 1100) return "late bear";
  return "extended accumulation";
}

const step = (x: number | null, help: [number, number?], hurt: [number, number?], helpBelow = false) => {
  // Generic two-sided step: helps above help[0] (+1) and help[1] (+2); hurts below hurt[0] (-1) and hurt[1] (-2). Flip with helpBelow.
  if (x === null) return null;
  if (!helpBelow) {
    if (help[1] !== undefined && x > help[1]) return 2;
    if (x > help[0]) return 1;
    if (hurt[1] !== undefined && x < hurt[1]) return -2;
    if (x < hurt[0]) return -1;
    return 0;
  }
  if (help[1] !== undefined && x < help[1]) return 2;
  if (x < help[0]) return 1;
  if (hurt[1] !== undefined && x >= hurt[1]) return -2;
  if (x >= hurt[0]) return -1;
  return 0;
};

export function evidence(c: Ctx, t: number, d: DayRead, m: ReturnType<typeof macroReads>) {
  const isLast = t === c.dates.length - 1;
  const ph = halvingPhase(d.halvingDay);
  const lateBearish = ph === "late bear" || ph === "extended accumulation";
  const lateCycle = ph === "late markup" || ph === "distribution danger";
  const o = isLast ? c.f.live.options : undefined;
  const f = isLast ? c.f.live.funding : undefined;

  // Real yield with the 30d move adding a step.
  let ry = step(m.realYield, [1, 0], [2, 3], true);
  if (ry !== null && m.realYield30 !== null) {
    if (m.realYield30 >= 0.25) ry = Math.max(-2, ry - 1);
    else if (m.realYield30 <= -0.25) ry = Math.min(2, ry + 1);
  }
  const ibitVol = [...c.f.ibit.volume.entries()].filter(([k]) => k <= d.date).sort(([a], [b]) => a.localeCompare(b));
  const ibitX = ibitVol.length > 31 ? ibitVol.at(-1)![1] / mean(ibitVol.slice(-31, -1).map((x) => x[1])) : null;
  // CEX 30d netflow with relabel filter: drop single-day moves over 100K BTC.
  let cex: number | null = null;
  {
    let sum = 0;
    let n = 0;
    for (let k = t - 29; k <= t; k++) {
      const a = v(c, "exch_supply", k);
      const b = v(c, "exch_supply", k - 1);
      if (a === null || b === null) continue;
      n++;
      if (Math.abs(a - b) <= 100_000) sum += a - b;
    }
    cex = n >= 25 ? sum : null;
  }
  const oiHist = c.oiDaily.filter((x) => x.date <= d.date);
  const oi24 = oiHist.length >= 2 ? (oiHist.at(-1)!.v / oiHist.at(-2)!.v - 1) * 100 : null;
  const mcap = v(c, "market_cap", t);
  const oiMcap = isLast && c.f.live.oiUsd && mcap ? (c.f.live.oiUsd / mcap) * 100 : null;
  const lossRank = (() => {
    const x = v(c, "realized_loss_sum_24h", t);
    const w = windowVals(c, c.s.realized_loss_sum_24h!, t - 364, t);
    return x === null || !w.length ? null : rankLe(w, x);
  })();
  const fundStep = (x: number | null) => {
    if (x === null) return null;
    const [lo2, hi2] = ph === "early bear" || ph === "mid bear" ? [-44, 64] : ph === "markup" || ph === "early markup" ? [-54, 80] : lateCycle ? [-54, 40] : [-30, 80];
    if (x < lo2) return 2;
    if (x < -5) return 1;
    if (x >= hi2) return -2;
    if (x > 25) return -1;
    return 0;
  };
  const dvolStep = (x: number | null) => {
    if (x === null) return null;
    if (lateCycle) return x > 90 ? -2 : x > 70 ? -1 : 0;
    if (x > 90) return 2;
    if (x > 70) return 1;
    if ((ph === "mid bear" || lateBearish) && x <= 45) return -1;
    if ((ph === "early bear" || ph === "markup" || ph === "early markup") && x <= 35) return -1;
    return 0;
  };
  const oiMcapStep = (x: number | null) => {
    if (x === null) return null;
    const [h, u1, u2] = lateBearish ? [2, 3.5, 4.5] : lateCycle ? [1.2, 2, 3] : [1.5, 2.5, 3.5];
    if (x < h) return 2;
    if (x >= u2) return -2;
    if (x >= u1) return -1;
    return 0;
  };
  const famProfit = d.deep.rows.some((x) => ["mvrv", "nupl", "supply_in_profit"].includes(x.key) && x.met);
  const famMiner = d.deep.rows.find((x) => x.key === "puell")!.met;
  const callMinusPut = o?.skew25d1w !== undefined && o?.skew25d1w !== null ? -o.skew25d1w * 100 : null;

  const rows: { key: string; layer: "macro" | "cycle" | "onchain" | "positioning"; label: string; value: number | null; raw: number | null; weight: number; hidden?: boolean }[] = [
    { key: "m2", layer: "macro", label: "US money supply, 1 year", value: m.m2yoy, raw: m.m2yoy === null ? null : m.m2yoy > 3 ? 1 : m.m2yoy < -2 ? -2 : m.m2yoy < 0 ? -1 : 0, weight: 1.2 },
    { key: "dxy", layer: "macro", label: "Dollar strength, 3 months", value: m.dxy3m, raw: m.dxy3m === null ? null : m.dxy3m < -2 ? 1 : m.dxy3m > 2 ? -1 : 0, weight: 1.2 },
    { key: "fed_bs", layer: "macro", label: "Fed balance sheet, 4 weeks", value: m.fed4w, raw: m.fed4w === null ? null : m.fed4w > 0.5 ? 1 : m.fed4w < -0.5 ? -2 : m.fed4w < -0.1 ? -1 : 0, weight: 1 },
    { key: "curve", layer: "macro", label: "Yield curve, 10y minus 2y", value: m.curve, raw: m.curve === null ? null : m.curve > 1 ? 1 : m.curve < -0.5 ? -2 : m.curve < 0 ? -1 : 0, weight: 1 },
    { key: "rrp", layer: "macro", label: "Fed overnight reverse repo", value: m.rrp, raw: m.rrp === null || m.rrp30 === null ? null : m.rrp < 100 && m.rrp30 < -20 ? 1 : m.rrp30 > 50 ? -1 : 0, weight: 1, hidden: true },
    { key: "real_yield", layer: "macro", label: "Real interest rate, 10 years", value: m.realYield, raw: ry, weight: 1 },
    { key: "hy", layer: "macro", label: "Junk-bond spread", value: m.hy, raw: m.hy === null ? null : m.hy < 3 ? 1 : m.hy >= 5.5 ? -2 : m.hy >= 4 ? -1 : 0, weight: 1 },
    { key: "ma_stack", layer: "cycle", label: "Price above weekly averages", value: d.top.maStack, raw: d.top.maStack <= 1 ? 2 : d.top.maStack === 4 ? -2 : d.top.maStack === 3 ? -1 : 0, weight: 1 },
    { key: "aviv", layer: "cycle", label: "Price vs active-investor cost (AVIV)", value: v(c, "aviv", t), raw: step(v(c, "aviv", t), [1, 0.75], [1.5, 2.5], true), weight: 1.5 },
    { key: "halving", layer: "cycle", label: "Halving cycle phase", value: d.halvingDay, raw: ph === "mid bear" ? 1 : lateBearish ? 2 : ph === "markup" ? -1 : lateCycle ? -2 : 0, weight: 1 },
    { key: "drawdown", layer: "cycle", label: "Fall from all-time high", value: d.drawdown.fromHighPct, raw: d.drawdown.fromHighPct >= 70 ? 2 : d.drawdown.fromHighPct >= 40 ? 1 : d.drawdown.fromHighPct < 25 ? -1 : 0, weight: 1 },
    { key: "bottom_checks", layer: "onchain", label: "Bottom checks fired", value: (famProfit ? 1 : 0) + (famMiner ? 1 : 0), raw: famProfit && famMiner ? 1 : famProfit || famMiner ? 0 : -1, weight: 1 },
    { key: "lth_mvrv", layer: "onchain", label: "Long-term holders' profit", value: v(c, "lth_mvrv", t), raw: (() => { const x = v(c, "lth_mvrv", t); return x === null ? null : x < 0.85 ? 2 : x < 1 ? 1 : x >= 2 ? -2 : 0; })(), weight: 1 },
    { key: "sth_mvrv", layer: "onchain", label: "Recent buyers' profit", value: v(c, "sth_mvrv", t), raw: step(v(c, "sth_mvrv", t), [1, 0.85], [1.5, 2], true), weight: 1 },
    { key: "liveliness", layer: "onchain", label: "Old coins moving (liveliness)", value: v(c, "liveliness", t), raw: step(v(c, "liveliness", t), [0.62, 0.55], [0.7, 0.78], true), weight: 1 },
    { key: "realized_loss", layer: "onchain", label: "Losses taken, ranked in its year", value: lossRank, raw: lossRank === null ? null : lossRank <= 0.023 ? 2 : lossRank <= 0.275 ? 1 : lossRank >= 1 - 0.034 ? -2 : lossRank >= 1 - 0.219 ? -1 : 0, weight: 1 },
    { key: "us_premium", layer: "onchain", label: "US buyers' price premium", value: isLast ? (c.f.live.usPremium ?? null) : null, raw: isLast ? step(c.f.live.usPremium ?? null, [0.02, 0.1], [-0.02, -0.1]) : null, weight: 1 },
    { key: "ibit", layer: "onchain", label: "Largest ETF's trading", value: ibitX, raw: ibitX === null ? null : ibitX > 2 ? 2 : ibitX > 1.3 ? 1 : ibitX <= 0.7 ? -1 : 0, weight: 1 },
    { key: "cex_netflow", layer: "onchain", label: "Coins into exchanges, 30 days", value: cex, raw: cex === null ? null : cex <= -50_000 ? 2 : cex <= -15_000 ? 1 : cex >= 50_000 ? -2 : cex >= 15_000 ? -1 : 0, weight: 1 },
    { key: "oi_24h", layer: "onchain", label: "Futures bets, 24-hour change", value: oi24, raw: oi24 === null ? null : oi24 <= -5 ? 2 : oi24 <= -2 ? 1 : oi24 > 5 ? -1 : 0, weight: 0.7 },
    { key: "lth_sopr", layer: "onchain", label: "Long-term holders' sale price vs cost", value: v(c, "lth_sopr_24h", t), raw: step(v(c, "lth_sopr_24h", t), [1, 0.8], [1.3, 1.6], true), weight: 1 },
    { key: "funding", layer: "positioning", label: "Funding now", value: f?.avg7d ?? null, raw: fundStep(f?.avg7d ?? null), weight: 0.7 },
    { key: "dvol", layer: "positioning", label: "Expected volatility", value: o?.dvol ?? null, raw: dvolStep(o?.dvol ?? null), weight: 0.7 },
    { key: "iv_term", layer: "positioning", label: "Volatility, near vs far dates", value: o ? (o.frontIv / o.backIv - 1) * 100 : null, raw: o ? (o.frontIv > o.backIv * 1.05 ? 2 : o.backIv > o.frontIv * 1.1 ? -2 : 0) : null, weight: 0.7 },
    { key: "skew", layer: "positioning", label: "Crash-protection premium", value: callMinusPut, raw: callMinusPut === null ? null : callMinusPut < -15 ? 2 : callMinusPut < -6 ? 1 : callMinusPut > 10 ? -2 : callMinusPut > 3 ? -1 : 0, weight: 0.7 },
    { key: "oi_mcap", layer: "positioning", label: "Futures bets vs market size", value: oiMcap, raw: oiMcapStep(oiMcap), weight: 0.7 },
  ];

  // Stock-market correlation tilts macro vs on-chain.
  const corr = btcSpxCorr(c, d.date);
  const tilt = corr === null ? 0 : (clamp(corr, 0.3, 0.6) - 0.3) / 0.3;
  const macroMul = corr === null ? 1 : 0.75 + 0.75 * tilt;
  const onchainMul = corr === null ? 1 : 1.5 - 0.75 * tilt;
  const scored = rows.map((x) => {
    const mul = x.layer === "macro" ? macroMul : x.layer === "onchain" ? onchainMul : 1;
    const w = x.raw === null ? null : clamp(x.raw * x.weight * mul, -3, 3);
    return { ...x, weighted: w === null ? null : Math.round(w * 2) / 2 };
  });
  const total = scored.reduce((s, x) => s + (x.weighted ?? 0), 0);
  const sign = Math.sign(total);
  const agree = sign === 0 ? 0 : scored.filter((x) => x.weighted !== null && Math.sign(x.weighted) === sign).length / 26;
  const label = total >= 16 ? "Strong positive lean" : total > 8 ? "Positive lean" : total >= 2 ? "Mild positive lean" : total > -2 ? "Mixed signals" : total > -8 ? "Mild negative lean" : total > -16 ? "Negative lean" : "Strong negative lean";
  const layers = { macro: 0, cycle: 0, onchain: 0, positioning: 0 };
  for (const x of scored) layers[x.layer] += x.weighted ?? 0;
  const families = evidenceFamilies(c, t, d, m);
  return {
    total, label, agreePct: agree * 100, agreeLeads: agree < 0.65, corr, macroMul, onchainMul, halvingPhase: ph, layers,
    rows: scored, coverage: scored.filter((x) => x.raw !== null).length, families: families.rows,
    helping: families.helping, hurting: families.hurting, strength: families.strength,
  };
}

/** The 17 evidence families (second check). vague: conflict pairs; each group with a help and a hurt costs 10. */
function evidenceFamilies(c: Ctx, t: number, d: DayRead, m: ReturnType<typeof macroReads>) {
  const mv = v(c, "mvrv", t);
  const nu = v(c, "nupl", t);
  const sp = v(c, "supply_in_profit_share", t);
  const dirN = (x: number | null, help: number, hurt: number, helpBelow = true) =>
    x === null ? null : helpBelow ? (x <= help ? 1 : x > hurt ? -1 : 0) : x > help ? 1 : x <= hurt ? -1 : 0;
  const profit = (() => {
    const xs = [mv === null ? null : (1.75 - mv) / 0.25, nu === null ? null : (0.3 - nu) / 0.1, sp === null ? null : (50 - sp) / 5].filter(fin);
    if (!xs.length) return null;
    const a = mean(xs);
    return a > 0 ? 1 : a < 0 ? -1 : 0;
  })();
  const close = d.close;
  const sth = d.levels.sth!;
  const o = t === c.dates.length - 1 ? c.f.live.options : undefined;
  const f = t === c.dates.length - 1 ? c.f.live.funding : undefined;
  const oi7 = (() => { const h = c.oiDaily.filter((x) => x.date <= d.date); return h.length >= 8 ? (h.at(-1)!.v / h.at(-8)!.v - 1) * 100 : null; })();
  const rows = [
    { key: "holder profitability", group: "holder", dir: profit },
    { key: "recent-buyer costs", group: "holder", dir: dirN(close / sth, 1.0, 1.1) },
    { key: "long-term holder spending", group: "holder", dir: dirN(v(c, "lth_sopr_24h", t), 1.0, 1.05) },
    { key: "miner revenue", group: "holder", dir: dirN(v(c, "puell_multiple", t), 0.95, 1.0) },
    { key: "hash-rate trend", group: "holder", dir: d.proximity.parts.hash_ribbon!.pts === 6 ? 1 : 0 },
    { key: "money supply, 1 year", group: "macro", dir: dirN(m.m2yoy, 2, 0, false) },
    { key: "the US dollar, 3 months", group: "macro", dir: dirN(m.dxy3m, -0.5, 0.5) },
    { key: "central-bank liquidity", group: "macro", dir: m.fed4w === null ? null : m.fed4w > 0 ? 1 : m.fed4w <= -1 ? -1 : 0 },
    { key: "the yield curve", group: "macro", dir: dirN(m.curve, 0.5, 0, false) },
    { key: "real interest rates", group: "macro", dir: dirN(m.realYield, 0, 1) },
    { key: "credit conditions", group: "macro", dir: dirN(m.hy, 3, 4) },
    { key: "stock-market fear", group: "macro", dir: dirN(m.vix, 15, 10, false) },
    { key: "perpetual funding, a year", group: "positioning", dir: f ? (f.avg7d < -5 ? 1 : f.avg7d > 25 ? -1 : 0) : null },
    { key: "futures positioning", group: "positioning", dir: oi7 === null ? null : oi7 <= -10 ? 1 : oi7 > 5 ? -1 : 0 },
    { key: "options positioning", group: "positioning", dir: o?.skew25d1w == null ? null : o.skew25d1w <= 0.08 ? 1 : o.skew25d1w > 0.15 ? -1 : 0 },
    { key: "ETF flows, 7 days", group: "holder", dir: d.etf ? (d.etf.sum7 > 100e6 ? 1 : d.etf.sum7 <= -200e6 ? -1 : 0) : null },
    { key: "US spot pricing", group: "holder", dir: t === c.dates.length - 1 && c.f.live.usPremium != null ? (c.f.live.usPremium > 0.02 ? 1 : c.f.live.usPremium <= -0.02 ? -1 : 0) : null },
  ];
  let cost = 0;
  for (const g of ["macro", "holder", "positioning"]) {
    const ds = rows.filter((x) => x.group === g).map((x) => x.dir);
    if (ds.includes(1) && ds.includes(-1)) cost += 10;
  }
  return {
    rows,
    helping: rows.filter((x) => x.dir === 1).length,
    hurting: rows.filter((x) => x.dir === -1).length,
    strength: 100 - Math.min(35, cost),
  };
}

function btcSpxCorr(c: Ctx, date: string) {
  const spx = [...c.f.spx.entries()].filter(([k]) => k <= date).sort(([a], [b]) => a.localeCompare(b)).slice(-31);
  if (spx.length < 31) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let k = 1; k < spx.length; k++) {
    const [d0, s0] = spx[k - 1]!;
    const [d1, s1] = spx[k]!;
    const b0 = v(c, "close", c.idx.get(d0) ?? -1);
    const b1 = v(c, "close", c.idx.get(d1) ?? -1);
    if (b0 === null || b1 === null) continue;
    xs.push(Math.log(b1 / b0));
    ys.push(Math.log(s1 / s0));
  }
  if (xs.length < 20) return null;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let k = 0; k < xs.length; k++) { sxy += (xs[k]! - mx) * (ys[k]! - my); sxx += (xs[k]! - mx) ** 2; syy += (ys[k]! - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
}

// ---------------------------------------------------------------- thermometer (SPEC 1.14)

export function thermometer(c: Ctx, t: number) {
  const ema30 = (() => {
    const xs = c.fundingDaily.filter((x) => x.date <= c.dates[t]!).slice(-90);
    if (xs.length < 30) return null;
    const k = 2 / 31;
    let e = xs[0]!.v;
    for (let i = 1; i < xs.length; i++) e = xs[i]!.v * k + e * (1 - k);
    return e;
  })();
  const inputs = {
    mvrv_z: { x: v(c, "mvrv_z", t), w: 14.29, pts: [[-1, 0], [0, 20], [0.5, 35], [1.5, 50], [3.5, 75], [6, 92], [8, 100]] as [number, number][] },
    nupl: { x: v(c, "nupl", t), w: 20.24, pts: [[-0.25, 0], [0, 20], [0.25, 40], [0.5, 60], [0.75, 85], [1, 100]] as [number, number][] },
    funding_ema30: { x: ema30, w: 22.62, pts: [[-30, 0], [-5, 40], [25, 55], [50, 85], [75, 100]] as [number, number][] },
    sopr: { x: v(c, "sopr_24h", t), w: 17.86, pts: [[0.95, 0], [0.99, 25], [1, 45], [1.02, 75], [1.05, 100]] as [number, number][] },
    puell: { x: v(c, "puell_multiple", t), w: 7.14, pts: [[0, 0], [0.3, 10], [0.5, 25], [1, 45], [2, 65], [3.4, 90], [5, 100]] as [number, number][] },
    reserve_risk: { x: v(c, "reserve_risk", t), w: 11.9, pts: [[0.0007, 0], [0.001, 10], [0.002, 25], [0.005, 50], [0.01, 75], [0.02, 92], [0.05, 100]] as [number, number][] },
    rhodl: { x: v(c, "rhodl_ratio", t), w: 5.95, pts: [[300, 0], [600, 10], [1000, 25], [2500, 45], [6000, 65], [15000, 85], [50000, 100]] as [number, number][] },
  };
  const parts: Record<string, { value: number | null; heat: number | null; weight: number }> = {};
  let sum = 0;
  let missing = false;
  for (const [k, i] of Object.entries(inputs)) {
    const heat = i.x === null ? null : curve(i.pts, i.x);
    parts[k] = { value: i.x, heat, weight: i.w };
    if (heat === null) missing = true;
    else sum += (heat * i.w) / 100;
  }
  const score = missing ? null : sum;
  const zone = score === null ? null : score < 20 ? "Ice Cold" : score < 40 ? "Cold" : score < 55 ? "Warm" : score < 70 ? "Hot" : "Burning";
  return { score, zone, parts, partial: sum };
}

// ---------------------------------------------------------------- next test and range (SPEC 1.15)

export function nextTest(c: Ctx, t: number, d: DayRead) {
  const close = d.close;
  const costs = { realized: d.levels.realized, sth: d.levels.sth, lth: d.levels.lth, tmm: d.levels.tmm };
  const nearest = (Object.entries(costs).filter(([, x]) => fin(x)) as [string, number][]).sort((a, b) => Math.abs(a[1] - close) - Math.abs(b[1] - close))[0]!;
  // Odds of a close at or past the level within 7 days: random walk without drift, daily log returns since 2017
  // drawn independently (seeded, so the same day always gives the same odds).
  const start = c.idx.get("2017-01-01") ?? 0;
  const rets: number[] = [];
  for (let k = start + 1; k <= t; k++) { const a = v(c, "close", k - 1); const b = v(c, "close", k); if (a !== null && b !== null) rets.push(Math.log(b / a)); }
  const mu = mean(rets);
  const dm = rets.map((x) => x - mu);
  const need = Math.log(nearest[1] / close);
  let seed = 20260101;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const PATHS = 20000;
  let hit = 0;
  for (let p = 0; p < PATHS; p++) {
    let cum = 0;
    for (let j = 0; j < 7; j++) {
      cum += dm[Math.floor(rnd() * dm.length)]!;
      if ((need >= 0 && cum >= need) || (need < 0 && cum <= need)) { hit++; break; }
    }
  }
  // vague: 7-day range method. Stand-in: 90th percentile of past absolute 7-day log moves since 2017, either side of the close.
  const abs7: number[] = [];
  for (let k = 0; k + 7 <= rets.length; k++) abs7.push(Math.abs(rets.slice(k, k + 7).reduce((x, y) => x + y, 0)));
  const q = quantile(abs7, 0.9);
  const lo = -q;
  const hi = q;
  const odds = hit / PATHS;
  const windows = PATHS;
  return { level: nearest[0], price: nearest[1], odds: windows ? odds : null, range7d: [close * Math.exp(lo), close * Math.exp(hi)] as [number, number] };
}

// ---------------------------------------------------------------- posture (SPEC 1.1, 1.2, 1.3)

export const POSTURES = ["Trim more", "Trim", "Hold", "Wait", "Add", "Add more"] as const;
export type Posture = (typeof POSTURES)[number];

export function zones(rp: number, price: number) {
  const defs = [
    { key: "B", name: "Approach", lo: 1.11, hi: 1.25, share: 10 },
    { key: "C", name: "Core", lo: 1.0, hi: 1.11, share: 15 },
    { key: "D", name: "Conviction", lo: 0.88, hi: 1.0, share: 15 },
    { key: "E", name: "Deep", lo: 0.7, hi: 0.88, share: 10 },
  ];
  // A price exactly on a boundary belongs to the upper zone.
  return defs.map((z) => ({ ...z, from: rp * z.lo, to: rp * z.hi, current: price >= rp * z.lo && price < rp * z.hi }));
}

export function posture(d: DayRead, opts: { sourcesCurrent: boolean; band: "buy" | "hold" | "sell" | null; risk5Sell: boolean; spot: number }) {
  const z = zones(d.levels.realized!, opts.spot);
  const topActive = d.top.stage === "Active" || d.top.stage === "Strong";
  const bottomClear = d.warningsActive > 0 ? false : d.warningsUnknown > 0 ? null : true;
  const staged = {
    current_authorities: opts.sourcesCurrent,
    top_gate: !topActive,
    risk_permission: opts.band === "buy",
    bottom_zone: d.stage === "Nearing lows" || d.stage === "Low watch",
    bottom_clear: bottomClear,
    coverage: true,
    projection: z.some((x) => x.current),
  } as Record<string, boolean | null>;
  const stagedPass = Object.values(staged).every((x) => x === true);
  const topWatch = d.top.stage !== "None" || (d.cwRisk.score ?? 0) >= 0.75;
  const stagedSell = { risk_sell_5: opts.risk5Sell, top_watch: topWatch, recovery_priority: d.stage !== "Recovering" } as Record<string, boolean | null>;
  const stagedSellPass = Object.values(stagedSell).every((x) => x === true);
  const topSell = { ...stagedSell, top_active: topActive, exhaustion: d.top.exhaustion } as Record<string, boolean | null>;
  const topSellPass = Object.values(topSell).every((x) => x === true);
  const recoveryBuy = { recovering: d.stage === "Recovering", etf: d.etf ? true : null } as Record<string, boolean | null>;
  const recoveryPass = Object.values(recoveryBuy).every((x) => x === true);

  const disagree = topActive && (d.stage === "Low watch" || d.stage === "Recovering");
  let word: Posture = "Wait";
  if (!opts.sourcesCurrent || disagree) word = "Wait";
  else if (topActive && !topSellPass) word = "Wait";
  else if (d.recoveryBar.met && d.warningsActive === 0) word = recoveryPass ? "Add more" : opts.band === "hold" ? "Hold" : "Wait";
  else if (topSellPass) word = "Trim more";
  else if (opts.band === "hold") word = "Hold";
  else if (stagedPass) word = "Add";
  else if (stagedSellPass) word = "Trim";

  // Summary sentence from the first blocking condition.
  const parts: string[] = [];
  const blockers = Object.entries(staged).filter(([, x]) => x !== true);
  if (word === "Wait") {
    if (blockers.length === 1 && blockers[0]![0] === "bottom_clear" && d.warningsActive > 0) parts.push(`A staged buy is blocked by ${d.warningsActive} warning${d.warningsActive > 1 ? "s" : ""}.`);
    else if (blockers.length) parts.push(`A staged buy is blocked by ${blockers.length} open condition${blockers.length > 1 ? "s" : ""}: ${blockers.map(([k, x]) => `${COND_WORDS[k] ?? k}${x === null ? " (unavailable)" : ""}`).join(", ")}.`);
    parts.push(stagedSellPass ? "Selling is a live path." : "Selling is not a live path.");
    if (!d.recoveryBar.met) parts.push(`A confirmed recovery still needs a close back above recent-buyer cost ($${((d.levels.sth ?? 0) / 1000).toFixed(1)}K).`);
  }
  return { word, staged, stagedPass, stagedSell, stagedSellPass, topSell, topSellPass, recoveryBuy, recoveryPass, zones: z, summary: parts.join(" "), deepArmed: blockers.length === 1 && blockers[0]![0] === "bottom_clear" };
}

export const COND_WORDS: Record<string, string> = {
  current_authorities: "sources current",
  top_gate: "top signals not active",
  risk_permission: "CW Risk confirmed in the buy band",
  bottom_zone: "cycle stage near the lows",
  bottom_clear: "warnings clear",
  coverage: "decision inputs present",
  projection: "price inside a buy zone",
  risk_sell_5: "CW Risk 0.60 or more for 5 closes",
  top_watch: "top watch",
  recovery_priority: "no recovery in progress",
  top_active: "top signals active",
  exhaustion: "cycle exhaustion",
  recovering: "stage Recovering",
  etf: "ETF flows measured",
};

/** Bottom proximity alone, cheap enough to run for every day since 2014 (Home chart). */
export function proximityAt(c: Ctx, t: number) {
  const close = v(c, "close", t);
  const rp = v(c, "realized_price", t);
  if (close === null || rp === null) return null;
  let under = 0;
  for (let k = t; k >= 0; k--) {
    const cl = v(c, "close", k);
    const rpk = v(c, "realized_price", k);
    if (cl === null || rpk === null || cl >= rpk) break;
    under++;
  }
  const w = weeklyRsi(c, t).now;
  const dist = c.dist200w[t];
  return proximity(c, t, close, rp, under, w, fin(dist) ? dist : null, daysSinceHalving(c.dates[t]!)).score;
}
