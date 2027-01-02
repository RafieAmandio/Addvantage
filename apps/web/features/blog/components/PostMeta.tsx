import type { PostSummary } from "@/features/blog/types";

const HOUSE = "TradeVantage";

/** The author's initial, or the mark for a post by the desk itself. */
export function Avatar({ name }: { name: string }) {
  const who = name.trim() || HOUSE;
  return who === HOUSE ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/brand/tile.svg" alt="" className="h-10 w-10 shrink-0 rounded-full" />
  ) : (
    <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-tv-ink text-[16px] font-semibold text-tv-paper">
      {[...who][0]!.toUpperCase()}
    </span>
  );
}

export function PostMeta({ post, className = "" }: { post: PostSummary; className?: string }) {
  return (
    <div className={`flex items-center gap-3 text-[14px] leading-[1.35] ${className}`}>
      <Avatar name={post.author} />
      <p>
        <span className="block font-semibold text-tv-ink">{post.author}</span>
        <span className="text-tv-mute">
          {post.publishedAt && (
            <>
              <time dateTime={post.publishedAt}>{new Date(post.publishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" })}</time>
              <span aria-hidden> · </span>
            </>
          )}
          {post.readingMinutes} min read
        </span>
      </p>
    </div>
  );
}
