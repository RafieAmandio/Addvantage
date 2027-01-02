"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CandlestickSeries, ColorType, LineStyle, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { FIB_LEVELS, INTERVALS, indexToTime, precisionOf, timeToIndex, type Point, type PostChartData, type Shape, type ShapeKind } from "@/features/blog/lib/chart";

export type Tool = ShapeKind | "select";

/** Linear maps between the pane's pixels and the chart's (time, price). */
interface Geometry {
  w: number;
  h: number;
  x: (t: number) => number;
  y: (p: number) => number;
  at: (x: number, y: number) => Point;
}

type XY = [number, number];
const MAX_PEN_POINTS = 400;

function geometry(chart: IChartApi, series: ISeriesApi<"Candlestick">, data: PostChartData): Geometry | null {
  const { bars, interval } = data;
  const step = INTERVALS[interval];
  const last = bars.length - 1;
  const w = chart.timeScale().width();
  const h = chart.panes()[0]?.getHeight() ?? 0;
  const x0 = chart.timeScale().timeToCoordinate(bars[0]![0] as UTCTimestamp);
  const x1 = chart.timeScale().timeToCoordinate(bars[last]![0] as UTCTimestamp);
  const top = series.coordinateToPrice(0) as number | null;
  const bottom = series.coordinateToPrice(h) as number | null;
  if (!w || !h || x0 === null || x1 === null || x0 === x1 || top === null || bottom === null || top === bottom) return null;
  const dp = precisionOf(bars[last]![4]);
  const gap = (x1 - x0) / last;
  return {
    w,
    h,
    x: (t) => x0 + timeToIndex(bars, step, t) * gap,
    y: (p) => ((top - p) / (top - bottom)) * h,
    at: (x, y) => ({ t: Math.round(indexToTime(bars, step, (x - x0) / gap)), p: Number((top - (y / h) * (top - bottom)).toFixed(dp)) }),
  };
}

function ShapeView({ s, g, dp, selected, onDown }: { s: Shape; g: Geometry; dp: number; selected: boolean; onDown?: (e: React.PointerEvent, part: number | "body") => void }) {
  const pts = s.points.map((p): XY => [g.x(p.t), g.y(p.p)]);
  const [a, b = a] = pts as [XY, XY?];
  const label = (x: number, y: number, text: string, anchor: "start" | "end" = "end") => (
    <text x={x} y={y} textAnchor={anchor} fontSize={12} fontWeight={500} fill={s.color} stroke="#fff" strokeWidth={4} paintOrder="stroke" style={{ fontVariantNumeric: "tabular-nums" }}>
      {text}
    </text>
  );
  // Each line is drawn once to see and once, wide and clear, to grab.
  const line = (p: XY, q: XY, key?: number, dash?: string) => (
    <g key={key}>
      <line x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} strokeDasharray={dash} />
      {onDown && <line x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke="transparent" strokeWidth={14} pointerEvents="stroke" />}
    </g>
  );

  let body: React.ReactNode;
  if (s.kind === "trend") body = line(a, b);
  else if (s.kind === "ray") {
    const dx = b[0] - a[0];
    const edge = dx >= 0 ? g.w : 0;
    const end: XY = dx === 0 ? [a[0], b[1] > a[1] ? g.h : 0] : [edge, a[1] + ((b[1] - a[1]) * (edge - a[0])) / dx];
    body = line(a, end);
  } else if (s.kind === "hline")
    body = (
      <>
        {line([0, a[1]], [g.w, a[1]])}
        {label(g.w - 6, a[1] - 5, s.points[0]!.p.toFixed(dp))}
      </>
    );
  else if (s.kind === "rect")
    body = <rect x={Math.min(a[0], b[0])} y={Math.min(a[1], b[1])} width={Math.abs(b[0] - a[0])} height={Math.abs(b[1] - a[1])} fill={s.color} fillOpacity={0.16} stroke="none" pointerEvents={onDown ? "all" : undefined} />;
  else if (s.kind === "fib") {
    const [p0, p1 = p0] = s.points as [Point, Point?];
    // On a small chart the levels bunch up: a label with no room under the last one is left out, the two ends never.
    let free = -Infinity;
    const roomy = FIB_LEVELS.filter((f) => {
      const at = Math.abs(b[1] - a[1]) * f;
      const ok = f === 0 || f === 1 || (at - free >= 13 && Math.abs(b[1] - a[1]) - at >= 13);
      if (ok) free = at;
      return ok;
    });
    body = (
      <>
        <g strokeWidth={1}>{FIB_LEVELS.map((f, k) => line([Math.min(a[0], b[0]), a[1] + (b[1] - a[1]) * f], [g.w, a[1] + (b[1] - a[1]) * f], k))}</g>
        {roomy.map((f) => (
          <g key={f}>{label(g.w - 6, a[1] + (b[1] - a[1]) * f - 4, `${f}  ${(p0.p + (p1.p - p0.p) * f).toFixed(dp)}`)}</g>
        ))}
        {line(a, b, undefined, "4 4")}
      </>
    );
  } else if (s.kind === "text")
    body = (
      <text x={a[0]} y={a[1]} fontSize={g.w < 420 ? 12 : 15} fontWeight={600} fill={s.color} stroke="#fff" strokeWidth={4} paintOrder="stroke" pointerEvents={onDown ? "all" : undefined}>
        {s.text}
      </text>
    );
  else {
    const d = `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L")}`;
    body = (
      <>
        <path d={d} fill="none" />
        {onDown && <path d={d} fill="none" stroke="transparent" strokeWidth={14} pointerEvents="stroke" />}
      </>
    );
  }

  return (
    <g stroke={s.color} strokeWidth={selected ? 2.25 : 1.5} strokeLinecap="round" strokeLinejoin="round" style={onDown && { cursor: "move", touchAction: "none" }} onPointerDown={onDown && ((e) => onDown(e, "body"))}>
      {body}
      {selected &&
        s.kind !== "pen" &&
        s.kind !== "text" &&
        pts.map((p, k) => (
          <circle key={k} cx={s.kind === "hline" ? g.w / 2 : p[0]} cy={p[1]} r={6} fill="#fff" strokeWidth={2} pointerEvents="all" style={{ cursor: "grab" }} onPointerDown={onDown && ((e) => onDown(e, k))} />
        ))}
    </g>
  );
}

export interface ChartEditing {
  tool: Tool;
  color: string;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onShapes: (shapes: Shape[]) => void;
  /** A one-off tool was used; the toolbar goes back to select. */
  onDone: () => void;
}

/** Candles with the author's drawings over them. Readers get it still; with `editing` the drawings can be made, moved and removed. */
export function PostChart({ data, editing }: { data: PostChartData; editing?: ChartEditing }) {
  const box = useRef<HTMLDivElement>(null);
  const [g, setG] = useState<Geometry | null>(null);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [typing, setTyping] = useState<Shape | null>(null);
  const drag = useRef<{ part: number | "body" | "new"; from: Point; shape: Shape } | null>(null);
  const { bars, interval, room } = data;
  const dp = precisionOf(bars.at(-1)![4]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const last = bars.length - 1;
    const chart = createChart(el, {
      autoSize: true,
      // Still, so the page scrolls past it and the drawings stay where the author put them.
      handleScroll: false,
      handleScale: false,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#6B6D72", fontFamily: getComputedStyle(el).fontFamily, fontSize: 12, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: "#ECEBE7", style: LineStyle.Solid } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: room, bottom: room } },
      timeScale: { borderVisible: false, timeVisible: interval !== "1d", secondsVisible: false },
      crosshair: { vertLine: { color: "#8A8C91", labelBackgroundColor: "#111214" }, horzLine: { color: "#8A8C91", labelBackgroundColor: "#111214" } },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#1F7A4A",
      downColor: "#B33A30",
      wickUpColor: "#1F7A4A",
      wickDownColor: "#B33A30",
      borderVisible: false,
      priceLineVisible: false,
      priceFormat: { type: "price", precision: dp, minMove: 10 ** -dp },
    });
    series.setData(bars.map(([t, open, high, low, close]) => ({ time: t as UTCTimestamp, open, high, low, close })));

    let raf = 0;
    // The chart lays itself out on its own frame, so read its scales on the one after.
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => setG(geometry(chart, series, data)));
      });
    };
    const fit = () => {
      // A little room on the right to draw into the future.
      chart.timeScale().setVisibleLogicalRange({ from: -0.5, to: last + Math.max(6, last * 0.15) });
      measure();
    };
    fit();
    chart.timeScale().subscribeSizeChange(fit);
    return () => {
      cancelAnimationFrame(raf);
      chart.remove();
    };
    // The drawings and caption live outside the canvas: only these rebuild it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bars, interval, room, dp]);

  // A drawing in progress belongs to the tool that started it.
  const tool = editing?.tool;
  useLayoutEffect(() => {
    drag.current = null;
    setDraft(null);
  }, [tool]);

  const local = (e: React.PointerEvent): XY => {
    const r = e.currentTarget.closest("svg")!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const put = (s: Shape) => {
    if (!editing) return;
    const has = data.shapes.some((x) => x.id === s.id);
    editing.onShapes(has ? data.shapes.map((x) => (x.id === s.id ? s : x)) : [...data.shapes, s]);
  };

  const onDownPane = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!editing || !g || e.button !== 0) return;
    if (editing.tool === "select") return editing.onSelect(null);
    const from = g.at(...local(e));
    const shape: Shape = { id: crypto.randomUUID(), kind: editing.tool, color: editing.color, points: [from] };
    if (shape.kind === "text") {
      e.preventDefault();
      return setTyping({ ...shape, text: "" });
    }
    if (shape.kind !== "hline" && shape.kind !== "pen") shape.points = [from, from];
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { part: "new", from, shape };
    setDraft(shape);
  };

  const onDownShape = (s: Shape) => (e: React.PointerEvent, part: number | "body") => {
    if (!editing || !g || e.button !== 0) return;
    e.stopPropagation();
    editing.onSelect(s.id);
    const svg = e.currentTarget.closest("svg")!;
    svg.focus({ preventScroll: true });
    svg.setPointerCapture(e.pointerId);
    drag.current = { part, from: g.at(...local(e)), shape: s };
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || !g) return;
    const now = g.at(...local(e));
    const round = (p: number) => Number(p.toFixed(dp));
    setDraft((prev) => {
      const s = d.shape;
      if (d.part === "body" || (s.kind === "hline" && d.part !== "new")) {
        const moved = s.points.map((p) => ({ t: p.t + now.t - d.from.t, p: round(p.p + now.p - d.from.p) }));
        return { ...s, points: moved };
      }
      if (d.part !== "new") return { ...s, points: s.points.map((p, k) => (k === d.part ? now : p)) };
      if (s.kind === "hline") return { ...s, points: [now] };
      if (s.kind !== "pen") return { ...s, points: [s.points[0]!, now] };
      const path = prev?.points ?? s.points;
      const end = path.at(-1)!;
      const far = Math.hypot(g.x(end.t) - g.x(now.t), g.y(end.p) - g.y(now.p)) >= 3;
      return far && path.length < MAX_PEN_POINTS ? { ...s, points: [...path, now] } : prev;
    });
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !editing || !g || !draft) return;
    setDraft(null);
    if (d.part === "new") {
      // A click that never moved is not a line.
      const [p, q] = [draft.points[0]!, draft.points.at(-1)!];
      if (draft.kind !== "hline" && Math.hypot(g.x(p.t) - g.x(q.t), g.y(p.p) - g.y(q.p)) < 4) return;
      put(draft);
      // The pen stays on for the next stroke. Nothing is left selected, so a new colour is for the next drawing.
      if (draft.kind !== "pen") editing.onDone();
    } else put(draft);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!editing) return;
    if ((e.key === "Delete" || e.key === "Backspace") && editing.selected) {
      e.preventDefault();
      editing.onShapes(data.shapes.filter((s) => s.id !== editing.selected));
      editing.onSelect(null);
    } else if (e.key === "Escape") {
      drag.current = null;
      setDraft(null);
      editing.onSelect(null);
      editing.onDone();
    }
  };

  const finishTyping = (keep: boolean) => {
    if (!typing || !editing) return;
    const text = typing.text?.trim();
    if (keep && text) put({ ...typing, text });
    setTyping(null);
    editing.onDone();
  };

  const shown = draft && data.shapes.some((s) => s.id === draft.id) ? data.shapes.map((s) => (s.id === draft.id ? draft : s)) : draft ? [...data.shapes, draft] : data.shapes;

  return (
    <div className="relative h-[300px] w-full select-none md:h-[380px]">
      <div ref={box} className="h-full w-full" role="img" aria-label={`${data.symbol} ${interval.toUpperCase()} candlestick chart${data.caption ? `: ${data.caption}` : ""}`} />
      {g && (
        <svg
          width={g.w}
          height={g.h}
          tabIndex={editing ? -1 : undefined}
          aria-label={editing ? "Drawing area" : undefined}
          aria-hidden={editing ? undefined : true}
          className="absolute left-0 top-0 z-10 overflow-hidden !outline-none"
          style={editing ? { touchAction: tool === "select" ? "pan-y" : "none", cursor: tool === "select" ? "default" : "crosshair" } : { pointerEvents: "none" }}
          onPointerDown={onDownPane}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => {
            drag.current = null;
            setDraft(null);
          }}
          onKeyDown={onKey}
        >
          {shown.map((s) =>
            s.id === typing?.id ? null : (
              <ShapeView key={s.id} s={s} g={g} dp={dp} selected={editing?.selected === s.id} onDown={tool === "select" ? onDownShape(s) : undefined} />
            ),
          )}
        </svg>
      )}
      {typing && g && (
        <input
          autoFocus
          aria-label="Chart text"
          value={typing.text}
          maxLength={80}
          onChange={(e) => setTyping({ ...typing, text: e.target.value })}
          onBlur={() => finishTyping(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") finishTyping(true);
            if (e.key === "Escape") finishTyping(false);
          }}
          className="absolute z-20 w-44 border-b border-tv-ink bg-[#fff] px-1 text-[16px] font-semibold outline-none"
          style={{ left: Math.max(0, Math.min(g.x(typing.points[0]!.t), g.w - 176)), top: g.y(typing.points[0]!.p) - 18, color: typing.color }}
        />
      )}
    </div>
  );
}
