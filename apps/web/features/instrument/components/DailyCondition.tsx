"use client";

import { useEffect, useMemo, useRef } from "react";
import { ColorType, HistogramSeries, LineSeries, LineStyle, createChart, type UTCTimestamp } from "lightweight-charts";
import { ATR_PERIOD } from "@tradevantage/shared";
import type { Bar } from "@/features/chart/components/PriceChart";
import { dailyCondition } from "@/features/instrument/lib/indicators";

const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000) as UTCTimestamp;
const DAYS = 90;

/** Last 90 trading days: daily RSI 14 on top, each day's range as % of ATR below. */
export function DailyCondition({ daily, height = 300 }: { daily: Bar[]; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const points = useMemo(() => dailyCondition(daily, ATR_PERIOD).slice(-DAYS), [daily]);

  useEffect(() => {
    const el = ref.current;
    if (!el || points.length === 0) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "#121212" },
        textColor: "rgba(255,255,255,.55)",
        fontFamily: "Geist, sans-serif",
        fontSize: 12,
        attributionLogo: false,
        panes: { separatorColor: "rgba(255,255,255,.12)" },
      },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false },
      crosshair: { mode: 0, vertLine: { color: "rgba(255,255,255,.3)", labelBackgroundColor: "#1A1A1A" }, horzLine: { color: "rgba(255,255,255,.3)", labelBackgroundColor: "#1A1A1A" } },
      handleScroll: false,
      handleScale: false,
    });

    const rsi = chart.addSeries(LineSeries, {
      color: "#FFD400",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      title: "RSI",
      priceFormat: { type: "price", precision: 1, minMove: 0.1 },
      autoscaleInfoProvider: () => ({ priceRange: { minValue: 10, maxValue: 90 } }),
    });
    rsi.setData(points.filter((p) => p.rsi !== null).map((p) => ({ time: sec(p.time), value: p.rsi! })));
    for (const [price, label] of [[70, "70"], [30, "30"]] as const) {
      rsi.createPriceLine({ price, color: "rgba(255,255,255,.35)", lineStyle: LineStyle.Dashed, lineWidth: 1, title: label, axisLabelVisible: false });
    }

    const range = chart.addSeries(
      HistogramSeries,
      { priceLineVisible: false, lastValueVisible: true, title: "% ATR", priceFormat: { type: "price", precision: 0, minMove: 1 } },
      1,
    );
    range.setData(
      points
        .filter((p) => p.rangeUsedPct !== null)
        .map((p) => ({
          time: sec(p.time),
          value: p.rangeUsedPct!,
          // Days that ran past a full ATR stand out; the rest stay quiet.
          color: p.rangeUsedPct! >= 100 ? "rgba(255,212,0,.8)" : "rgba(255,255,255,.28)",
        })),
    );
    range.createPriceLine({ price: 100, color: "rgba(255,255,255,.35)", lineStyle: LineStyle.Dashed, lineWidth: 1, title: "ATR", axisLabelVisible: false });

    chart.panes()[0]?.setHeight(Math.round(height * 0.55));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [points, height]);

  if (points.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-xl bg-black/30 text-[14px] text-white/40" style={{ height }}>
        No daily candles stored for this pair yet.
      </div>
    );
  }
  return <div ref={ref} className="w-full" style={{ height }} />;
}
