import { describe, it, expect } from "vitest";
import { rsiSeries, atrSeries, dailyCondition } from "@/features/instrument/lib/indicators";
import { readConditions, reactionPct, surprise } from "@/features/instrument/lib/conditions";
import type { CalendarEvent } from "@/features/calendar/types";

describe("indicators", () => {
  it("rsiSeries ends on the Wilder reference values (70.46, then 66.25)", () => {
    const closes = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28];
    const r = rsiSeries(closes);
    expect(r[13]).toBeNull();
    expect(r[14]!.toFixed(2)).toBe("70.46");
    expect(rsiSeries([...closes, 46.0])[15]!.toFixed(2)).toBe("66.25");
  });

  it("atrSeries seeds with the mean true range, then smooths", () => {
    const bars = [10, 11, 12, 13].map((c) => ({ high: c + 1, low: c - 1, close: c }));
    const a = atrSeries(bars, 2);
    expect(a.slice(0, 2)).toEqual([null, null]);
    expect(a[2]).toBe(2);
    expect(a[3]).toBe(2);
  });

  it("dailyCondition drops weekends and measures range against the prior ATR", () => {
    const day = (d: string, c: number) => ({ time: `${d}T00:00:00.000Z`, open: c, high: c + 1, low: c - 1, close: c });
    // 2026-12-05/06 are Sat/Sun.
    const pts = dailyCondition([day("2026-12-03", 10), day("2026-12-04", 10), day("2026-12-05", 10), day("2026-12-06", 10), day("2026-12-07", 10)], 1);
    expect(pts.map((p) => p.time.slice(0, 10))).toEqual(["2026-12-03", "2026-12-04", "2026-12-07"]);
    expect(pts[2]!.rangeUsedPct).toBe(100);
  });
});

describe("readConditions", () => {
  const now = Date.parse("2026-12-16T08:00:00Z");
  const ev = (h: number, impact: CalendarEvent["impact"]): CalendarEvent => ({
    id: String(h), ts: new Date(now + h * 3_600_000).toISOString(), region: "US", title: "USD — CPI m/m", impact,
  });

  it("stands aside before a high-impact release", () => {
    const r = readConditions({ now, events: [ev(2, "high")], usedPct: 40, rsi1d: 50 });
    expect(r.level).toBe("wait");
    expect(r.checks[0]!.detail).toBe("CPI m/m in 2h 0m");
  });

  it("is clear with no event, room in the range and RSI not stretched", () => {
    expect(readConditions({ now, events: [ev(30, "high"), ev(-1, "high")], usedPct: 40, rsi1d: 50 }).level).toBe("clear");
  });

  it("takes the worst check", () => {
    expect(readConditions({ now, events: [], usedPct: 80, rsi1d: 50 }).level).toBe("caution");
    expect(readConditions({ now, events: [], usedPct: 120, rsi1d: 75 }).level).toBe("wait");
  });
});

describe("release helpers", () => {
  it("surprise compares actual with forecast", () => {
    expect(surprise("0.4%", "-0.1%")).toBe(1);
    expect(surprise("3.6%", "3.7%")).toBe(-1);
    expect(surprise("245K", "245K")).toBe(0);
    expect(surprise("", "1%")).toBeNull();
  });

  it("reactionPct measures release-hour open to next-hour close", () => {
    const h = [
      { time: "2026-12-15T13:00:00.000Z", open: 1.1, close: 1.1 },
      { time: "2026-12-15T14:00:00.000Z", open: 1.1, close: 1.1 },
    ];
    expect(reactionPct(h, "2026-12-15T13:30:00.000Z")!.toFixed(4)).toBe("0.0000");
    expect(reactionPct(h, "2026-12-15T14:30:00.000Z")).toBeNull();
  });
});

import { keyLevels, lotSize, pipSize, toFourHour, trend, atrPercentile } from "@/features/instrument/lib/desk";

describe("desk", () => {
  const day = (d: string, h: number, l: number, c: number) => ({ time: `${d}T00:00:00.000Z`, open: c, high: h, low: l, close: c });

  it("pip sizes", () => {
    expect(pipSize("EUR/USD")).toBe(0.0001);
    expect(pipSize("USDJPY")).toBe(0.01);
    expect(pipSize("XAU/USD")).toBe(0.1);
  });

  it("keyLevels: prev day, prev week, round numbers, distance in pips", () => {
    // Week of Mon 2026-12-07, then Mon 14 and Tue 15.
    const daily = [
      day("2026-12-07", 1.09, 1.08, 1.085), day("2026-12-11", 1.095, 1.081, 1.09),
      day("2026-12-14", 1.087, 1.083, 1.085), day("2026-12-15", 1.086, 1.084, 1.085),
    ];
    const lv = keyLevels({ symbol: "EURUSD", price: 1.085, daily });
    const get = (l: string) => lv.filter((x) => x.label === l).map((x) => x.price);
    expect(get("Prev day high")).toEqual([1.087]);
    expect(get("Prev week high")).toEqual([1.095]);
    expect(get("Prev week low")).toEqual([1.08]);
    const round = get("Round number").map((p) => p.toFixed(4));
    expect(round).toEqual(["1.0900", "1.0800"]);
    expect(Math.round(lv.find((x) => x.label === "Prev day high")!.pips)).toBe(20);
    expect(lv[0]!.price).toBeGreaterThanOrEqual(lv.at(-1)!.price);
  });

  it("lotSize at 2%: 10k account, 20 pip stop on EURUSD = 1.00 lot", () => {
    const r = lotSize({ symbol: "EUR/USD", balance: 10_000, riskPct: 2, entry: 1.085, stop: 1.083 });
    expect(r.riskUsd).toBe(200);
    expect(Math.round(r.stopPips)).toBe(20);
    expect(r.lots).toBe(1);
    expect(lotSize({ symbol: "XAU/USD", balance: 10_000, riskPct: 1, entry: 2650, stop: 2640 }).lots).toBe(0.1);
    expect(lotSize({ symbol: "EUR/GBP", balance: 10_000, riskPct: 1, entry: 0.85, stop: 0.84 }).lots).toBeNull();
  });

  it("toFourHour groups on the UTC 4h grid", () => {
    const h = [0, 1, 2, 3, 4].map((i) => ({ time: new Date(Date.UTC(2026, 11, 15, i)).toISOString(), open: i, high: i + 1, low: i - 1, close: i }));
    const f = toFourHour(h);
    expect(f).toHaveLength(2);
    expect(f[0]).toMatchObject({ open: 0, high: 4, low: -1, close: 3 });
  });

  it("trend and atrPercentile on a steady rise", () => {
    const daily = Array.from({ length: 120 }, (_, i) => {
      const t = new Date(Date.UTC(2026, 0, 1) + i * 86_400_000);
      return { time: t.toISOString(), open: 1 + i / 100, high: 1.01 + i / 100, low: 0.99 + i / 100, close: 1 + i / 100 };
    });
    expect(trend(daily)).toEqual({ daily: "up", weekly: "up" });
    expect(atrPercentile(daily, 20)).not.toBeNull();
  });
});

import { liveAtr } from "@/features/instrument/lib/desk";

describe("liveAtr", () => {
  const row = { atr: 0.00664, dailyHigh: 1.07793, dailyLow: 1.073, exhaustionPct: 74.2, upperLevel: 1.07964, lowerLevel: 1.07129 };
  it("stretches today's range to a price below the stored low", () => {
    const r = liveAtr(row, 1.07066);
    expect(r.dailyLow).toBe(1.07066);
    expect(Math.round(r.exhaustionPct)).toBe(109);
    expect(r.upperLevel).toBeCloseTo(1.0773, 5);
  });
  it("leaves the row alone when price is inside the range", () => {
    expect(liveAtr(row, 1.075)).toBe(row);
  });
});

import { rsiDivergences } from "@/features/instrument/lib/indicators";
import { toHours, toWeekly } from "@/features/instrument/lib/desk";

describe("RSI divergence and timeframes", () => {
  const mk = (closes: number[]) => closes.map((c, i) => ({ time: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000).toISOString(), open: c, high: c + 0.1, low: c - 0.1, close: c }));
  // Strong rally to a high, pullback, then a weaker grind to a marginally higher high.
  const up = [...Array.from({ length: 20 }, (_, i) => 100 + i), ...Array.from({ length: 8 }, (_, i) => 119 - i * 1.5), ...Array.from({ length: 16 }, (_, i) => 107 + i * 0.85), ...Array.from({ length: 10 }, (_, i) => 119 - i)];
  it("finds a bearish divergence on a weaker higher high", () => {
    const d = rsiDivergences(mk(up));
    expect(d.some((x) => x.kind === "bearish" && x.to.price > x.from.price && x.to.rsi < x.from.rsi)).toBe(true);
  });
  it("mirrors to a bullish divergence", () => {
    const d = rsiDivergences(mk(up.map((c) => 240 - c)));
    expect(d.some((x) => x.kind === "bullish" && x.to.price < x.from.price && x.to.rsi > x.from.rsi)).toBe(true);
  });
  it("finds nothing in a steady trend", () => {
    expect(rsiDivergences(mk(Array.from({ length: 80 }, (_, i) => 100 + i)))).toEqual([]);
  });
  it("groups 12H on UTC halves and weeks from Monday", () => {
    const h = mk(Array.from({ length: 48 }, (_, i) => i));
    const t = toHours(h, 12);
    expect(t.map((b) => b.time.slice(11, 13))).toEqual(["00", "12", "00", "12"]);
    expect(t[0]).toMatchObject({ open: 0, close: 11, high: 11.1, low: -0.1 });
    const d = Array.from({ length: 14 }, (_, i) => ({ time: new Date(Date.UTC(2026, 11, 7) + i * 86_400_000).toISOString(), open: i, high: i, low: i, close: i }));
    const w = toWeekly(d); // 2026-12-07 is a Monday
    expect(w.map((b) => b.time.slice(0, 10))).toEqual(["2026-12-07", "2026-12-14"]);
    expect(w[0]).toMatchObject({ open: 0, close: 6 });
  });
});

describe("hidden divergence", () => {
  const mk = (closes: number[]) => closes.map((c, i) => ({ time: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000).toISOString(), open: c, high: c + 0.1, low: c - 0.1, close: c }));
  // Uptrend: sharp drop to a low, rally, then a deeper RSI dip that holds a higher price low.
  const series = [...Array.from({ length: 20 }, (_, i) => 100 + i * 0.5), ...Array.from({ length: 6 }, (_, i) => 110 - i * 0.6), ...Array.from({ length: 12 }, (_, i) => 107 + i * 1.2), ...Array.from({ length: 6 }, (_, i) => 120 - i * 2.2), ...Array.from({ length: 12 }, (_, i) => 108 + i)];
  it("flags a higher price low with a lower RSI low as hidden bullish", () => {
    const d = rsiDivergences(mk(series));
    expect(d.some((x) => x.kind === "hidden-bullish" && x.to.price > x.from.price && x.to.rsi < x.from.rsi)).toBe(true);
  });
});
