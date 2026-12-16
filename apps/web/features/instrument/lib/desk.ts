import type { Bar } from "@/features/chart/components/PriceChart";
import { atrSeries, tradingDay } from "@/features/instrument/lib/indicators";

const flat = (s: string) => s.replace("/", "").toUpperCase();
const weekdays = (daily: Bar[]) =>
  daily.filter((b) => {
    const d = tradingDay(b.time).getUTCDay();
    return d !== 0 && d !== 6;
  });

/** One pip (FX) or the usual tick traders count in, per instrument. */
export function pipSize(symbol: string): number {
  const s = flat(symbol);
  if (s.startsWith("XAU")) return 0.1;
  if (s.startsWith("XAG") || s.startsWith("WTI")) return 0.01;
  if (s === "HG1") return 0.0005;
  if (/^(SPX|NDX|DJI|DAX|FTSE|FCHI|STOXX50E|DXY)$/.test(s)) return s === "DXY" ? 0.01 : 1;
  return s.endsWith("JPY") ? 0.01 : 0.0001;
}

export interface Level {
  label: string;
  price: number;
  /** Signed distance from price, in pips (positive = above). */
  pips: number;
}

/**
 * The levels a desk trader marks before a session: today, previous day and previous week
 * extremes, the ATR band and the nearest round numbers, each with its distance in pips.
 */
export function keyLevels(input: {
  symbol: string;
  price: number;
  daily: Bar[];
  today?: { high: number; low: number };
  atr?: { upper: number; lower: number };
}): Level[] {
  const { symbol, price, today, atr } = input;
  const pip = pipSize(symbol);
  const bars = weekdays(input.daily);
  const raw: [string, number][] = [];

  if (today) raw.push(["Today high", today.high], ["Today low", today.low]);
  const prev = bars.at(-2);
  if (prev) raw.push(["Prev day high", prev.high], ["Prev day low", prev.low]);

  // Previous ISO week (Mon to Fri) before the one the last bar sits in.
  const weekOf = (b: Bar) => {
    const d = tradingDay(b.time);
    return Math.floor((d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000) / (7 * 86_400_000));
  };
  const last = bars.at(-1);
  if (last) {
    const pw = bars.filter((b) => weekOf(b) === weekOf(last) - 1);
    if (pw.length) raw.push(["Prev week high", Math.max(...pw.map((b) => b.high))], ["Prev week low", Math.min(...pw.map((b) => b.low))]);
  }
  if (atr) raw.push(["ATR top", atr.upper], ["ATR floor", atr.lower]);

  const step = pip * 100; // "00" handles: 1.0800, 157.00, 2650.0
  const up = Math.ceil(price / step) * step;
  const dn = Math.floor(price / step) * step;
  raw.push(["Round number", up === price ? up + step : up], ["Round number", dn === price ? dn - step : dn]);

  return raw
    .map(([label, p]) => ({ label, price: p, pips: (p - price) / pip }))
    .sort((a, b) => b.price - a.price);
}

const sma = (xs: number[], n: number) => (xs.length < n ? null : xs.slice(-n).reduce((a, b) => a + b, 0) / n);

export type Trend = "up" | "down" | "mixed";

/** Daily: close vs 20 and 50 day averages. Weekly: last weekly close vs its 10 week average. */
export function trend(daily: Bar[]): { daily: Trend | null; weekly: Trend | null } {
  const bars = weekdays(daily);
  const closes = bars.map((b) => b.close);
  const c = closes.at(-1);
  const s20 = sma(closes, 20);
  const s50 = sma(closes, 50);
  const d: Trend | null =
    c === undefined || s20 === null || s50 === null ? null : c > s20 && s20 > s50 ? "up" : c < s20 && s20 < s50 ? "down" : "mixed";

  const weeks = new Map<string, number>();
  for (const b of bars) {
    const t = tradingDay(b.time);
    const monday = new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
    weeks.set(monday, b.close);
  }
  const wc = [...weeks.values()];
  const w10 = sma(wc, 10);
  const wl = wc.at(-1);
  const w: Trend | null = wl === undefined || w10 === null ? null : wl > w10 * 1.002 ? "up" : wl < w10 * 0.998 ? "down" : "mixed";
  return { daily: d, weekly: w };
}

/** Where today's ATR ranks against the last year of daily ATRs (0 = quietest, 100 = widest). */
export function atrPercentile(daily: Bar[], period: number, lookback = 250): number | null {
  const a = atrSeries(weekdays(daily), period).filter((x): x is number => x !== null).slice(-lookback);
  const cur = a.at(-1);
  if (cur === undefined || a.length < 20) return null;
  return Math.round((a.filter((x) => x <= cur).length / a.length) * 100);
}

/** Units per 1.00 lot. ponytail: CFD-style contract sizes; brokers differ on indices and oil. */
function contractSize(s: string): number | null {
  if (s.startsWith("XAU")) return 100;
  if (s.startsWith("XAG")) return 5000;
  if (s.startsWith("WTI")) return 1000;
  if (s === "HG1") return 25000;
  if (/^(SPX|NDX|DJI)$/.test(s)) return 1;
  if (/^[A-Z]{6}$/.test(s)) return 100_000;
  return null;
}

/**
 * Lots for a USD account so that hitting the stop loses `riskPct` of `balance`.
 * Null lots when the quote currency is not USD and the instrument is not USD-based (crosses),
 * since that needs a second rate.
 */
export function lotSize(input: { symbol: string; balance: number; riskPct: number; entry: number; stop: number }) {
  const s = flat(input.symbol);
  const { balance, riskPct, entry, stop } = input;
  const riskUsd = (balance * riskPct) / 100;
  const stopPips = Math.abs(entry - stop) / pipSize(s);
  const size = contractSize(s);
  if (!size || entry === stop || !(balance > 0)) return { riskUsd, stopPips, lots: null };
  const quote = /^(SPX|NDX|DJI|HG1)$/.test(s) ? "USD" : s.slice(-3);
  const base = s.slice(0, 3);
  const lossPerLotQuote = Math.abs(entry - stop) * size;
  const lossPerLotUsd = quote === "USD" ? lossPerLotQuote : base === "USD" ? lossPerLotQuote / entry : null;
  if (lossPerLotUsd === null) return { riskUsd, stopPips, lots: null };
  // Epsilon: 0.002 * 100000 is 200.00000000000003 in floats, which would floor 1.00 to 0.99.
  return { riskUsd, stopPips, lots: Math.floor((riskUsd / lossPerLotUsd) * 100 + 1e-6) / 100 };
}

/** Group 1h bars into 4h bars on the UTC 00/04/08/12/16/20 grid. */
/** Merge bars into buckets keyed by `key(ms)`; open of the first, close of the last. */
function bucket(bars: Bar[], key: (t: number) => number): Bar[] {
  const out = new Map<number, Bar>();
  for (const b of bars) {
    const k = key(Date.parse(b.time));
    const g = out.get(k);
    if (!g) out.set(k, { ...b, time: new Date(k).toISOString() });
    else Object.assign(g, { high: Math.max(g.high, b.high), low: Math.min(g.low, b.low), close: b.close });
  }
  return [...out.values()];
}

/** UTC-aligned 4H or 12H bars from 1H bars. */
export const toHours = (hourly: Bar[], n: number): Bar[] => bucket(hourly, (t) => t - (t % (n * 3_600_000)));
export const toFourHour = (hourly: Bar[]): Bar[] => toHours(hourly, 4);

/** Weeks starting Monday 00:00 UTC, from daily bars. */
const WEEK = 7 * 86_400_000;
const MONDAY = 4 * 86_400_000; // 1970-01-01 was a Thursday
export const toWeekly = (daily: Bar[]): Bar[] => bucket(daily, (t) => t - ((t - MONDAY) % WEEK));

/**
 * The ATR row is a snapshot from the last sync; price keeps moving. Stretch today's range to the
 * live price and recompute range used and the band (top = low + ATR, floor = high − ATR) from it.
 */
export function liveAtr<T extends { atr: number; dailyHigh: number; dailyLow: number; exhaustionPct: number; upperLevel: number; lowerLevel: number }>(
  row: T,
  price: number | null,
): T {
  if (price === null || !(row.atr > 0)) return row;
  const high = Math.max(row.dailyHigh, price);
  const low = Math.min(row.dailyLow, price);
  if (high === row.dailyHigh && low === row.dailyLow) return row;
  return { ...row, dailyHigh: high, dailyLow: low, exhaustionPct: ((high - low) / row.atr) * 100, upperLevel: low + row.atr, lowerLevel: high - row.atr };
}
