import { z } from "zod";

/**
 * A chart inside a post. The candles are saved with the post, so readers see what the author saw and the
 * drawings never drift. Drawing points are (time, price), so they hold when the timeframe or range changes.
 */
export const INTERVALS = { "1h": 3600, "4h": 14400, "1d": 86400 } as const;
export type Interval = keyof typeof INTERVALS;
export const COUNTS = [60, 120, 240] as const;
export const SHAPE_KINDS = ["trend", "ray", "hline", "rect", "fib", "text", "pen"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

const point = z.object({ t: z.number().finite(), p: z.number().finite() });
const shape = z.object({
  id: z.string(),
  kind: z.enum(SHAPE_KINDS),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  points: z.array(point).min(1),
  text: z.string().optional(),
});
/** [unix seconds, open, high, low, close] */
const candle = z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]);

export const chartSchema = z.object({
  symbol: z.string(),
  interval: z.enum(["1h", "4h", "1d"]),
  count: z.number().int().positive(),
  /** Last day shown (YYYY-MM-DD), or null for "up to when it was added". */
  until: z.string().nullable(),
  /** Empty space above and below price, as a share of the height. */
  room: z.number().min(0).max(0.4),
  bars: z.array(candle).min(2),
  shapes: z.array(shape),
  caption: z.string(),
});
export type PostChartData = z.infer<typeof chartSchema>;
export type Shape = z.infer<typeof shape>;
export type Point = z.infer<typeof point>;
export type Candle = z.infer<typeof candle>;

export const precisionOf = (price: number) => (price >= 1000 ? 2 : price >= 10 ? 3 : 5);

/** Bar index of a time: between bars it interpolates, outside them it runs on by the interval. */
export function timeToIndex(bars: Candle[], step: number, t: number): number {
  const last = bars.length - 1;
  if (t <= bars[0]![0]) return (t - bars[0]![0]) / step;
  if (t >= bars[last]![0]) return last + (t - bars[last]![0]) / step;
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (bars[mid]![0] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - bars[lo]![0]) / (bars[hi]![0] - bars[lo]![0]);
}

export function indexToTime(bars: Candle[], step: number, i: number): number {
  const last = bars.length - 1;
  if (i <= 0) return bars[0]![0] + i * step;
  if (i >= last) return bars[last]![0] + (i - last) * step;
  const lo = Math.floor(i);
  return bars[lo]![0] + (i - lo) * (bars[lo + 1]![0] - bars[lo]![0]);
}

interface ApiBar {
  ts: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
}

/** The feed quotes gold and others flat through the weekend. Crypto is the only market here that trades then. */
function weekend(symbol: string, t: number): boolean {
  if (/^(BTC|ETH)\//.test(symbol)) return false;
  const d = new Date(t * 1000);
  return d.getUTCDay() === 6 || (d.getUTCDay() === 0 && d.getUTCHours() < 22);
}

/** API bars to saved candles: gaps and closed hours dropped, prices on the instrument's decimals, 1h rolled up when 4h is asked. */
export function toCandles(rows: ApiBar[], symbol: string, interval: Interval, count: number): Candle[] {
  const out: Candle[] = [];
  for (const r of rows) {
    if (r.open === null || r.high === null || r.low === null || r.close === null) continue;
    const dp = precisionOf(r.close);
    const [o, h, l, c] = [r.open, r.high, r.low, r.close].map((v) => Number(v.toFixed(dp))) as [number, number, number, number];
    const t = Math.floor(Date.parse(r.ts) / 1000);
    if (weekend(symbol, t)) continue;
    const slot = interval === "4h" ? t - (t % INTERVALS["4h"]) : t;
    const prev = out.at(-1);
    if (prev && prev[0] === slot) out[out.length - 1] = [slot, prev[1], Math.max(prev[2], h), Math.min(prev[3], l), c];
    else out.push([slot, o, h, l, c]);
  }
  return out.slice(-count);
}

/** The /bars query for a chart. Reaches back far enough for markets that only trade a few hours a day. */
export function barsQuery(symbol: string, interval: Interval, count: number, until: string | null): string {
  const to = until ? new Date(`${until}T23:59:59Z`) : new Date();
  const daily = interval === "1d";
  const hours = daily ? count * 24 * 1.6 + 24 * 7 : count * (interval === "4h" ? 4 : 1) * 6;
  // The API returns at most 5000 bars, oldest first, so an hourly range must stay under that or the newest are cut.
  const span = (daily ? hours : Math.min(Math.max(hours, 24 * 10), 4900)) * 3600_000;
  return new URLSearchParams({
    symbol,
    interval: daily ? "1d" : "1h",
    from: new Date(to.getTime() - span).toISOString(),
    to: to.toISOString(),
  }).toString();
}
