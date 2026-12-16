"use client";

import { useEffect, useRef } from "react";
import {
  CandlestickSeries,
  ColorType,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type AutoscaleInfo,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Bar } from "@/features/chart/components/PriceChart";
import { rsiDivergences, rsiSeries, type DivergenceKind } from "@/features/instrument/lib/indicators";

export interface ChartLevel {
  price: number;
  label: string;
  kind: "plan" | "stop" | "target" | "atr" | "prev";
}

export interface ChartPin {
  time: string;
  kind: "news" | "macro";
  bias?: "bullish" | "bearish" | "neutral";
}

const LEVEL_STYLE: Record<ChartLevel["kind"], { color: string; style: LineStyle }> = {
  plan: { color: "#FFD400", style: LineStyle.Solid },
  stop: { color: "#FF454D", style: LineStyle.Solid },
  target: { color: "#00DD94", style: LineStyle.Solid },
  atr: { color: "rgba(255,212,0,.55)", style: LineStyle.Dashed },
  prev: { color: "rgba(255,255,255,.45)", style: LineStyle.Dotted },
};

const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000) as UTCTimestamp;

/** Colour and tag per kind, as TradingView's RSI Divergence draws them; hidden ones are dashed. */
export const DIV_STYLE: Record<DivergenceKind, { color: string; tag: string; label: string }> = {
  bullish: { color: "#00DD94", tag: "Bull", label: "Bull" },
  bearish: { color: "#FF454D", tag: "Bear", label: "Bear" },
  "hidden-bullish": { color: "rgba(0,221,148,.6)", tag: "H Bull", label: "Hidden bull" },
  "hidden-bearish": { color: "rgba(255,69,77,.6)", tag: "H Bear", label: "Hidden bear" },
};

/**
 * Candles with the desk's levels drawn on (plan, ATR band, previous day high/low, news and macro pins),
 * and an RSI 14 pane under them. RSI divergences are joined pivot to pivot on both panes.
 */
export function InstrumentChart({ bars, levels, pins, height = 460, show = ["bullish", "bearish"] }: { bars: Bar[]; levels: ChartLevel[]; pins: ChartPin[]; height?: number; show?: DivergenceKind[] }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || bars.length === 0) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#121212" }, textColor: "rgba(255,255,255,.55)", fontFamily: "Geist, sans-serif", fontSize: 12, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: "rgba(255,255,255,.12)", style: LineStyle.SparseDotted } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
      crosshair: { mode: 0, vertLine: { color: "rgba(255,255,255,.3)", labelBackgroundColor: "#1A1A1A" }, horzLine: { color: "rgba(255,255,255,.3)", labelBackgroundColor: "#1A1A1A" } },
    });
    const ref0 = bars.at(-1)!.close;
    const prec = ref0 >= 1000 ? 2 : ref0 >= 10 ? 3 : 5;
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#00DD94",
      downColor: "#FF454D",
      borderVisible: false,
      wickUpColor: "#00DD94",
      wickDownColor: "#FF454D",
      priceLineColor: "rgba(255,255,255,.5)",
      // Full instrument precision on the axis and level labels: 5 dp FX, 3 dp yen, 2 dp metals and indices.
      priceFormat: { type: "price", precision: prec, minMove: 10 ** -prec },
      // Keep plan entry/stop/targets on screen; ATR and PDH/PDL may sit outside the view.
      autoscaleInfoProvider: (base: () => AutoscaleInfo | null) => {
        const r = base();
        const plan = levels.filter((l) => l.kind === "plan" || l.kind === "stop" || l.kind === "target").map((l) => l.price);
        if (!r?.priceRange || plan.length === 0) return r;
        return { ...r, priceRange: { minValue: Math.min(r.priceRange.minValue, ...plan), maxValue: Math.max(r.priceRange.maxValue, ...plan) } };
      },
    });
    series.setData(bars.map((b) => ({ time: sec(b.time), open: b.open, high: b.high, low: b.low, close: b.close })));

    for (const l of levels) {
      const s = LEVEL_STYLE[l.kind];
      series.createPriceLine({ price: l.price, color: s.color, lineStyle: s.style, lineWidth: 1, title: l.label, axisLabelVisible: true });
    }

    // Snap each pin to the bar it falls in; lightweight-charts drops times that aren't in the data.
    const times = bars.map((b) => sec(b.time));
    const snap = (t: number) => {
      let best = times[0]!;
      for (const x of times) if (x <= t) best = x;
      return best;
    };
    const first = times[0]!;
    const pinMarkers =
      pins
        .filter((p) => sec(p.time) >= first)
        .map((p) => ({
          time: snap(sec(p.time)),
          position: p.kind === "macro" ? ("belowBar" as const) : ("aboveBar" as const),
          shape: "square" as const,
          size: 0.6,
          color: p.kind === "macro" ? "#FFD400" : p.bias === "bullish" ? "#00DD94" : p.bias === "bearish" ? "#FF454D" : "rgba(255,255,255,.7)",
        }))
        ;

    // RSI pane, with 70/50/30 guides.
    const closes = bars.map((b) => b.close);
    const rsi = rsiSeries(closes);
    const rsiLine = chart.addSeries(LineSeries, { color: "#FFD400", lineWidth: 1, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: "price", precision: 1, minMove: 0.1 }, autoscaleInfoProvider: () => ({ priceRange: { minValue: 10, maxValue: 90 } }) }, 1);
    rsiLine.setData(rsi.flatMap((v, i) => (v == null ? [] : [{ time: times[i]!, value: v }])));
    for (const [v, a] of [[70, 0.35], [50, 0.15], [30, 0.35]] as const) {
      rsiLine.createPriceLine({ price: v, color: `rgba(255,255,255,${a})`, lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: "" });
    }
    chart.panes()[1]?.setHeight(Math.round(height * 0.26));

    // Divergences: a line pivot to pivot on both panes, one tag at the second pivot where it confirms.
    const divs = rsiDivergences(bars).filter((d) => show.includes(d.kind));
    const tags = divs.map((d) => {
      const up = d.kind === "bullish" || d.kind === "hidden-bullish";
      return { time: times[d.to.i]!, position: up ? ("belowBar" as const) : ("aboveBar" as const), shape: "circle" as const, size: 0.1, color: DIV_STYLE[d.kind].color, text: DIV_STYLE[d.kind].tag };
    });
    createSeriesMarkers(series, [...pinMarkers, ...tags].sort((a, b) => a.time - b.time));
    createSeriesMarkers(rsiLine, tags);
    for (const d of divs) {
      const hidden = d.kind.startsWith("hidden");
      const opts = { color: DIV_STYLE[d.kind].color, lineWidth: 2 as const, lineStyle: hidden ? LineStyle.Dashed : LineStyle.Solid, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null };
      chart.addSeries(LineSeries, opts, 0).setData([{ time: times[d.from.i]!, value: d.from.price }, { time: times[d.to.i]!, value: d.to.price }]);
      chart.addSeries(LineSeries, opts, 1).setData([{ time: times[d.from.i]!, value: d.from.rsi }, { time: times[d.to.i]!, value: d.to.rsi }]);
    }
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [bars, levels, pins, height, show]);

  if (bars.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-xl bg-black/30 text-[14px] text-white/40" style={{ height }}>
        No candles stored for this pair yet.
      </div>
    );
  }
  return <div ref={ref} className="w-full" style={{ height }} />;
}
