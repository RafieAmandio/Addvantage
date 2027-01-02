"use client";

import { Node, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { useRef, useState } from "react";
import { FOREX_PAIRS } from "@tradevantage/shared";
import { PostChart, type Tool } from "@/features/blog/components/PostChart";
import { COUNTS, type PostChartData } from "@/features/blog/lib/chart";
import { loadCandles } from "@/features/blog/lib/load-chart";
import { cn } from "@/lib/cn";

const SYMBOLS = [...new Map([["BTC/USD", "Bitcoin"], ["ETH/USD", "Ethereum"], ...FOREX_PAIRS.map((p) => [p.symbol, p.label] as const)] as [string, string][])];

export const icon = (d: string) => (
  <svg viewBox="0 0 20 20" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

const TOOLS: [Tool, string, React.ReactNode][] = [
  ["select", "Select", icon("M5 3l10 7-4.5 1L8 16z")],
  ["trend", "Trend line", icon("M4 15.5L16 4.5M4 15.5h.01M16 4.5h.01")],
  ["ray", "Ray", icon("M4 15L17 5M13 5h4v4")],
  ["hline", "Level", icon("M2.5 10h15")],
  ["rect", "Zone", icon("M3.5 5.5h13v9h-13z")],
  ["fib", "Fibonacci", icon("M3 4h14M3 8h14M3 12h14M3 16h14")],
  ["text", "Text", icon("M5 5h10M10 5v11")],
  ["pen", "Pen", icon("M3.5 16.5l1-3.5L13 4.5l2.5 2.5L7 15.5z")],
];

const COLORS = [
  ["#111214", "Ink"],
  ["#1F7A4A", "Green"],
  ["#B33A30", "Red"],
  ["#2456C7", "Blue"],
] as const;

const RING = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-tv-ink";
const FIELD = `h-9 rounded-[10px] bg-transparent px-2 text-[16px] text-tv-graphite md:text-[14px] hover:bg-tv-paper ${RING}`;
const ICON = `tv-squircle flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] text-tv-graphite hover:bg-tv-paper disabled:opacity-30 disabled:hover:bg-transparent ${RING}`;

const BUTTON = `h-8 rounded-[10px] px-2.5 font-medium hover:bg-tv-paper disabled:opacity-35 disabled:hover:bg-transparent ${RING}`;

/** A row of choices with one picked. */
function Choices<T extends string | number>({ label, options, value, onPick }: { label: string; options: readonly (readonly [T, string])[]; value: T; onPick: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-[12px] bg-tv-paper p-0.5">
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => id !== value && onPick(id)} className={cn("h-8 min-w-9 rounded-[10px] px-2.5 text-[13px] font-medium text-tv-mute", RING, id === value && "bg-[#fff] text-tv-ink shadow-sm")}>
          {text}
        </button>
      ))}
    </div>
  );
}

function ChartBlock({ node, updateAttributes, deleteNode, editor }: NodeViewProps) {
  const data = node.attrs as PostChartData;
  const [tool, setTool] = useState<Tool>("select");
  const [color, setColor] = useState<string>(COLORS[0][0]);
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "empty">("idle");
  const request = useRef(0);

  // The candles and the setting that asked for them are saved in one step, so a failed load changes nothing.
  const load = async (change: Partial<PostChartData>) => {
    const mine = ++request.current;
    setStatus("loading");
    try {
      const bars = await loadCandles({ ...data, ...change });
      if (mine !== request.current) return;
      // Levels drawn on one market mean nothing on another.
      updateAttributes({ ...change, bars, ...(change.symbol && change.symbol !== data.symbol ? { shapes: [] } : {}) });
      setStatus("idle");
    } catch {
      if (mine === request.current) setStatus("empty");
    }
  };

  const setShapes = (shapes: PostChartData["shapes"]) => updateAttributes({ shapes });

  return (
    <NodeViewWrapper className="tv-post-chart">
      <div className="tv-chart overflow-hidden border border-tv-stone">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-tv-stone px-3 py-2.5" role="group" aria-label="Chart settings">
          <select aria-label="Market" className={cn(FIELD, "max-w-[132px] font-semibold text-tv-ink md:text-[16px]")} value={data.symbol} onChange={(e) => load({ symbol: e.target.value })}>
            {SYMBOLS.map(([symbol, label]) => (
              <option key={symbol} value={symbol} label={symbol === data.symbol ? symbol : `${symbol}  ${label}`} />
            ))}
          </select>
          <Choices label="Timeframe" value={data.interval} onPick={(interval) => load({ interval })} options={[["1h", "1H"], ["4h", "4H"], ["1d", "1D"]]} />
          <Choices label="Candles shown" value={data.count} onPick={(count) => load({ count })} options={COUNTS.map((n) => [n, String(n)] as const)} />
          <input type="date" aria-label="Last day shown" title="Last day shown" className={FIELD} value={data.until ?? ""} max={new Date().toISOString().slice(0, 10)} onChange={(e) => load({ until: e.target.value || null })} />
          <select aria-label="Price scale" title="Price scale" className={FIELD} value={data.room} onChange={(e) => updateAttributes({ room: Number(e.target.value) })}>
            <option value={0.1}>Tight</option>
            <option value={0.2}>Normal</option>
            <option value={0.35}>Wide</option>
          </select>
          <span role="status" className={cn("text-[13px]", status === "empty" ? "text-tv-downpaper" : "text-tv-mute")}>
            {status === "loading" ? "Loading" : status === "empty" ? "No candles for that range" : ""}
          </span>
        </div>

        <div className="md:flex">
          <div className="flex items-center gap-1 overflow-x-auto border-b border-tv-stone p-2 [scrollbar-width:none] md:flex-col md:border-b-0 md:border-r" role="toolbar" aria-label="Drawing tools">
            {TOOLS.map(([id, label, glyph]) => (
              <button
                key={id}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={tool === id}
                onClick={() => {
                  setTool(id);
                  setSelected(null);
                }}
                className={cn(ICON, tool === id && "bg-tv-ink text-tv-paper hover:bg-tv-ink")}
              >
                {glyph}
              </button>
            ))}
          </div>

          <div className="relative min-w-0 flex-1 p-2 md:p-4">
            <PostChart data={data} editing={{ tool, color, selected, onSelect: setSelected, onShapes: setShapes, onDone: () => setTool("select") }} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 border-t border-tv-stone px-3 py-1.5 text-[13px] text-tv-graphite">
          <span className="flex items-center" role="group" aria-label="Colour">
            {COLORS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={color === value}
                onClick={() => {
                  setColor(value);
                  if (selected) setShapes(data.shapes.map((s) => (s.id === selected ? { ...s, color: value } : s)));
                }}
                className={cn("flex h-8 w-8 items-center justify-center rounded-full", RING)}
              >
                <span className={cn("h-[18px] w-[18px] rounded-full", color === value && "outline outline-2 outline-offset-2 outline-tv-ink")} style={{ background: value }} />
              </button>
            ))}
          </span>
          <span className="ml-auto flex items-center gap-1">
            <button type="button" title="Undo" aria-label="Undo" className={ICON} onClick={() => editor.commands.undo()}>
              {icon("M7 4.5L3.5 8 7 11.5M4 8h8a4 4 0 010 8H9")}
            </button>
            <button
              type="button"
              className={BUTTON}
              disabled={!selected}
              onClick={() => {
                setShapes(data.shapes.filter((s) => s.id !== selected));
                setSelected(null);
              }}
            >
              Delete
            </button>
            <button type="button" className={BUTTON} disabled={data.shapes.length === 0} onClick={() => setShapes([])}>
              Clear
            </button>
            <button type="button" title="Remove chart" aria-label="Remove chart" className={ICON} onClick={deleteNode}>
              {icon("M4 6h12M8 6V4h4v2M5.5 6l.7 10h7.6l.7-10")}
            </button>
          </span>
        </div>
      </div>
      <input aria-label="Chart caption" placeholder="Caption" className="tv-post-caption outline-none placeholder:text-tv-mutedesk" maxLength={300} value={data.caption} onChange={(e) => updateAttributes({ caption: e.target.value })} />
    </NodeViewWrapper>
  );
}

const DEFAULTS: Omit<PostChartData, "bars"> = { symbol: "XAU/USD", interval: "1h", count: 120, until: null, room: 0.2, shapes: [], caption: "" };

/** The node for a new chart, candles included. */
export const newChart = async () => ({ type: "chart", attrs: { ...DEFAULTS, bars: await loadCandles(DEFAULTS) } });

export const ChartExtension = Node.create({
  name: "chart",
  group: "block",
  atom: true,
  selectable: false,
  addAttributes: () => ({ ...Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, { default: v, rendered: false }])), bars: { default: [], rendered: false } }),
  // Copying text around a chart leaves the chart out: HTML cannot carry its candles.
  renderHTML: () => ["div", { "data-chart": "" }],
  // Everything inside the block is its own: typing in a field or deleting a drawing must not reach the document.
  addNodeView: () => ReactNodeViewRenderer(ChartBlock, { stopEvent: () => true }),
});
