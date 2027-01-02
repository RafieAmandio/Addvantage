import Link from "next/link";
import { PostCover, type Tone } from "@/features/blog/components/PostCover";
import { PostMeta } from "@/features/blog/components/PostMeta";
import type { PostSummary } from "@/features/blog/types";

const TONES: Tone[] = ["white", "ink"];
const TITLE = "font-semibold tracking-[-0.025em] text-tv-ink";

export function PostGrid({ posts }: { posts: PostSummary[] }) {
  return (
    <ul className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((p, i) => (
        <li key={p.slug} data-reveal style={{ "--i": i % 3 } as React.CSSProperties}>
          <Link href={`/blog/${p.slug}`} className="group block">
            <PostCover post={p} tone={TONES[i % 2]!} />
            <h3 className={`mt-5 text-[22px] leading-[1.2] ${TITLE}`}>
              <span className="tv-underline">{p.title}</span>
            </h3>
            {p.subtitle && <p className="mt-2 line-clamp-2 text-[16px] leading-[1.45] text-tv-mute">{p.subtitle}</p>}
            <PostMeta post={p} className="mt-4" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The newest post, large. */
export function FeaturedPost({ post }: { post: PostSummary }) {
  return (
    <Link href={`/blog/${post.slug}`} className="tv-arrive group grid items-center gap-6 lg:grid-cols-[1.45fr_1fr] lg:gap-14">
      <PostCover post={post} tone="signal" className="rounded-[40px] md:rounded-[52px]" />
      <div>
        <h2 className={`text-[30px] leading-[1.08] md:text-[44px] ${TITLE}`}>
          <span className="tv-underline">{post.title}</span>
        </h2>
        {post.subtitle && <p className="mt-4 line-clamp-3 text-[18px] leading-[1.45] text-tv-mute md:text-[20px]">{post.subtitle}</p>}
        <PostMeta post={post} className="mt-7" />
      </div>
    </Link>
  );
}
