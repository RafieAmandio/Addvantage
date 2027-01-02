import { chartSchema, INTERVALS, timeToIndex, type Point } from "@/features/blog/lib/chart";
import type { PostSummary } from "@/features/blog/types";
import { cn } from "@/lib/cn";

const TONES = { signal: "bg-tv-signal text-tv-ink", ink: "bg-tv-ink text-tv-paper", white: "bg-[#fff] text-tv-ink" } as const;
export type Tone = keyof typeof TONES;

const coverSchema = chartSchema.pick({ symbol: true, interval: true, bars: true, shapes: true });
const W = 400;
const H = 250;
const TOP = 64;
const BOTTOM = 226;

/** The post's own chart, redrawn small in one colour. */
function ChartCover({ chart }: { chart: unknown }) {
  const parsed = coverSchema.safeParse(chart);
  if (!parsed.success) return null;
  const { symbol, interval, bars, shapes } = parsed.data;
  const high = Math.max(...bars.map((b) => b[2]));
  const low = Math.min(...bars.map((b) => b[3]));
  const gap = (W - 64) / (bars.length - 1);
  const px = (i: number) => 24 + i * gap;
  const y = (p: number) => TOP + ((high - p) / (high - low || 1)) * (BOTTOM - TOP);
  const at = (p: Point) => [px(timeToIndex(bars, INTERVALS[interval], p.t)), y(p.p)] as const;
  const body = Math.max(1.5, gap * 0.62);
  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="tv-cover-art h-full w-full" aria-hidden>
        {bars.map(([t, o, h, l, c], i) => (
          <g key={t} fill="currentColor" stroke="currentColor" opacity={c >= o ? 1 : 0.42}>
            <line x1={px(i)} x2={px(i)} y1={y(h)} y2={y(l)} strokeWidth={0.9} />
            <rect x={px(i) - body / 2} width={body} y={y(Math.max(o, c))} height={Math.max(1, Math.abs(y(o) - y(c)))} stroke="none" />
          </g>
        ))}
        {shapes.map((s) => {
          const a = at(s.points[0]!);
          const b = at(s.points[1] ?? s.points[0]!);
          // A level or zone from before these candles would sit on the edge or over the name.
          if (Math.min(a[1], b[1]) > H - 8 || Math.min(a[1], b[1]) < TOP - 10) return null;
          if (s.kind === "hline") return <line key={s.id} x1={0} x2={W} y1={a[1]} y2={a[1]} stroke="currentColor" strokeWidth={1.5} />;
          if (s.kind === "trend") return <line key={s.id} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="currentColor" strokeWidth={1.5} />;
          if (s.kind === "rect") return <rect key={s.id} x={Math.min(a[0], b[0])} y={Math.min(a[1], b[1])} width={Math.abs(a[0] - b[0])} height={Math.abs(a[1] - b[1])} fill="currentColor" opacity={0.14} />;
          return null;
        })}
      </svg>
      <span className="absolute left-[6%] top-[8%] text-[15px] font-semibold tracking-[-0.01em]">
        {symbol} <span className="font-normal opacity-60">{interval.toUpperCase()}</span>
      </span>
    </>
  );
}

/** A post's picture: its first image, else its first chart, else the mark. */
export function PostCover({ post, tone, className }: { post: PostSummary; tone: Tone; className?: string }) {
  return (
    <div className={cn("tv-cover tv-squircle relative aspect-[16/10] overflow-hidden rounded-[32px]", post.coverUrl ? "bg-tv-shadow" : TONES[tone], className)}>
      {post.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.coverUrl} alt="" loading={tone === "signal" ? "eager" : "lazy"} className="tv-cover-art tv-cover-img h-full w-full object-cover" />
      ) : post.coverChart ? (
        <ChartCover chart={post.coverChart} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/brand/tile.svg" alt="" className="tv-squircle absolute left-1/2 top-1/2 h-[30%] -translate-x-1/2 -translate-y-1/2 rounded-[14px]" />
      )}
    </div>
  );
}
