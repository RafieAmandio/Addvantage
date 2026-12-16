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
