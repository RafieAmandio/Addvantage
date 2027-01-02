import { PostChart } from "@/features/blog/components/PostChart";
import { chartSchema } from "@/features/blog/lib/chart";

export function ChartFigure({ attrs }: { attrs: unknown }) {
  const parsed = chartSchema.safeParse(attrs);
  if (!parsed.success) return null;
  const data = parsed.data;
  return (
    <figure data-reveal className="tv-post-chart">
      <div className="tv-chart p-4 md:p-6">
        <p className="mb-4 flex items-baseline justify-between gap-4 text-[14px] text-tv-mute">
          <span>
            <span className="mr-2 text-[18px] font-semibold tracking-[-0.02em] text-tv-ink">{data.symbol}</span>
            {data.interval.toUpperCase()}
          </span>
          <span>{new Date(data.bars.at(-1)![0] * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</span>
        </p>
        <PostChart data={data} />
      </div>
      {data.caption && <figcaption>{data.caption}</figcaption>}
    </figure>
  );
}
