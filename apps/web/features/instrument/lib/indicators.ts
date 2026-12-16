import type { Bar } from "@/features/chart/components/PriceChart";

/** Yahoo stamps some daily bars at 23:00 UTC the day before; +12h lands on the trading day. */
export const tradingDay = (iso: string) => new Date(Date.parse(iso) + 12 * 3_600_000);
const isWeekday = (b: Bar) => {
  const d = tradingDay(b.time).getUTCDay();
  return d !== 0 && d !== 6;
};

/** Wilder RSI per bar (null until there are `period` changes). Same math as the worker's rsi(). */
export function rsiSeries(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = closes.map(() => null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d > 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  const val = () => (loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  out[period] = val();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = val();
  }
  return out;
}

/** Wilder ATR per bar, seeded with the mean of the first `period` true ranges (matches sync-atr). */
export function atrSeries(bars: Pick<Bar, "high" | "low" | "close">[], period: number): (number | null)[] {
  const out: (number | null)[] = bars.map(() => null);
  let atr = 0;
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i]!;
    const pc = bars[i - 1]!.close;
    const tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
    if (i < period) atr += tr;
    else if (i === period) out[i] = atr = (atr + tr) / period;
    else out[i] = atr = (atr * (period - 1) + tr) / period;
  }
  return out;
}

export interface DailyPoint {
  time: string;
  rsi: number | null;
  /** That day's high-low as % of the ATR known at its open (previous day's ATR). */
  rangeUsedPct: number | null;
}

/** RSI and range-used per trading day, weekends dropped like the ATR sync does. */
export function dailyCondition(daily: Bar[], atrPeriod: number, rsiPeriod = 14): DailyPoint[] {
  const bars = daily.filter(isWeekday);
  const rsi = rsiSeries(bars.map((b) => b.close), rsiPeriod);
  const atr = atrSeries(bars, atrPeriod);
  return bars.map((b, i) => {
    const prev = i > 0 ? atr[i - 1] : null;
    return { time: b.time, rsi: rsi[i] ?? null, rangeUsedPct: prev ? ((b.high - b.low) / prev) * 100 : null };
  });
}

export type DivergenceKind = "bullish" | "bearish" | "hidden-bullish" | "hidden-bearish";

export interface Divergence {
  kind: DivergenceKind;
  /** Earlier and later pivot: bar index, price at the pivot, RSI at the pivot. */
  from: { i: number; price: number; rsi: number };
  to: { i: number; price: number; rsi: number };
}

/** RSI peaks and dips: bars whose RSI is the highest (or lowest) of `look` bars on each side. */
export function rsiPivots(rsi: (number | null)[], look = 5): { highs: number[]; lows: number[] } {
  const pivot = (i: number, cmp: (a: number, b: number) => boolean) => {
    const v = rsi[i];
    if (v == null || i < look || i + look >= rsi.length) return false;
    for (let k = i - look; k <= i + look; k++) if (k !== i && (rsi[k] == null || !cmp(v, rsi[k]!))) return false;
    return true;
  };
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = 0; i < rsi.length; i++) {
    if (pivot(i, (a, b) => a >= b)) highs.push(i);
    if (pivot(i, (a, b) => a <= b)) lows.push(i);
  }
  return { highs, lows };
}

/**
 * RSI divergences, the way TradingView's built-in "RSI Divergence" finds them: pivots on RSI
 * (5 bars each side), consecutive pivots 5 to 60 bars apart, price read at those bars.
 * - Bearish: price higher high, RSI lower high (reversal down).
 * - Bullish: price lower low, RSI higher low (reversal up).
 * - Hidden bearish: price lower high, RSI higher high (downtrend continues).
 * - Hidden bullish: price higher low, RSI lower low (uptrend continues).
 * A pivot needs 5 closed bars after it, so the newest divergence shows up 5 bars late.
 */
export function rsiDivergences(bars: Pick<Bar, "high" | "low" | "close">[], period = 14, look = 5, minGap = 5, maxGap = 60): Divergence[] {
  const rsi = rsiSeries(bars.map((b) => b.close), period);
  const { highs, lows } = rsiPivots(rsi, look);
  const out: Divergence[] = [];
  const pairs = (idx: number[], price: (i: number) => number, regular: DivergenceKind, hidden: DivergenceKind, regularIf: (dp: number, dr: number) => boolean) => {
    for (let n = 1; n < idx.length; n++) {
      const j = idx[n - 1]!;
      const i = idx[n]!;
      if (i - j < minGap || i - j > maxGap) continue;
      const dp = price(i) - price(j);
      const dr = rsi[i]! - rsi[j]!;
      const kind = regularIf(dp, dr) ? regular : regularIf(-dp, -dr) ? hidden : null;
      if (kind) out.push({ kind, from: { i: j, price: price(j), rsi: rsi[j]! }, to: { i, price: price(i), rsi: rsi[i]! } });
    }
  };
  pairs(highs, (i) => bars[i]!.high, "bearish", "hidden-bearish", (dp, dr) => dp > 0 && dr < 0);
  pairs(lows, (i) => bars[i]!.low, "bullish", "hidden-bullish", (dp, dr) => dp < 0 && dr > 0);
  return out.sort((a, b) => a.to.i - b.to.i);
}
