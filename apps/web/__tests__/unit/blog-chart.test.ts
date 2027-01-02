import { describe, expect, it } from "vitest";
import { barsQuery, indexToTime, timeToIndex, toCandles, type Candle } from "@/features/blog/lib/chart";
import { safeHref } from "@/features/blog/components/PostBody";

const H = 3600;
// Two hours, a weekend gap, two hours.
const bars: Candle[] = [0, H, 50 * H, 51 * H].map((t) => [t, 1, 2, 0, 1]);

describe("drawing positions", () => {
  it("places times between, before, after and across gaps, and comes back", () => {
    for (const [t, i] of [[0, 0], [H / 2, 0.5], [50 * H, 2], [53 * H, 5], [-2 * H, -2]] as const) {
      expect(timeToIndex(bars, H, t)).toBeCloseTo(i);
      expect(indexToTime(bars, H, i)).toBeCloseTo(t);
    }
    expect(timeToIndex(bars, H, 25.5 * H)).toBeCloseTo(1.5);
  });
});

it("rolls 1h bars into 4h and drops holes", () => {
  const row = (h: number, o: number, hi: number, lo: number, c: number) => ({ ts: new Date(h * H * 1000).toISOString(), open: o, high: hi, low: lo, close: c });
  const rows = [row(3, 10, 11, 9, 10), row(4, 20, 25, 19, 21), { ...row(5, 0, 0, 0, 0), close: null }, row(7, 21, 22, 15, 16)];
  expect(toCandles(rows, "EUR/USD", "4h", 10)).toEqual([[0, 10, 11, 9, 10], [4 * H, 20, 25, 15, 16]]);
  expect(toCandles(rows, "EUR/USD", "1h", 1)).toEqual([[7 * H, 21, 22, 15, 16]]);
});

it("drops weekend quotes except for crypto", () => {
  // Fri 21:00, Sat 12:00, Sun 21:00, Sun 22:00 UTC
  const rows = ["2026-12-04T21", "2026-12-05T12", "2026-12-06T21", "2026-12-06T22"].map((t) => ({ ts: `${t}:00:00Z`, open: 1, high: 1, low: 1, close: 1 }));
  expect(toCandles(rows, "XAU/USD", "1h", 9)).toHaveLength(2);
  expect(toCandles(rows, "BTC/USD", "1h", 9)).toHaveLength(4);
});

it("never asks for more hourly bars than the API returns", () => {
  const q = new URLSearchParams(barsQuery("BTC/USD", "4h", 240, "2026-12-01"));
  expect(Date.parse(q.get("to")!)).toBe(Date.parse("2026-12-01T23:59:59Z"));
  expect((Date.parse(q.get("to")!) - Date.parse(q.get("from")!)) / 3600_000).toBeLessThan(5000);
});

it("keeps only safe links", () => {
  expect(safeHref("https://a.com")).toBe("https://a.com");
  expect(safeHref("/faq")).toBe("/faq");
  for (const bad of ["javascript:alert(1)", "//evil.com", "data:text/html,x", null]) expect(safeHref(bad)).toBeNull();
});
