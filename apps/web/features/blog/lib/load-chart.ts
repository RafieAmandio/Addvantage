import { apiGet } from "@/lib/api/client";
import { barsQuery, toCandles, type Interval, type PostChartData } from "@/features/blog/lib/chart";

/** Fetches the candles to save with the post. Throws when the market has none for that range. */
export async function loadCandles({ symbol, interval, count, until }: Pick<PostChartData, "symbol" | "count" | "until"> & { interval: Interval }) {
  const { bars } = await apiGet<{ bars: Parameters<typeof toCandles>[0] }>(`/bars?${barsQuery(symbol, interval, count, until)}`);
  const candles = toCandles(bars, symbol, interval, count);
  if (candles.length < 2) throw new Error("No candles");
  return candles;
}
