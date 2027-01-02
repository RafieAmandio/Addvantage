import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import "@/features/marketing/landing.css";
import "@/features/blog/post.css";
import { CopyLink } from "@/features/blog/components/CopyLink";
import { PostBody } from "@/features/blog/components/PostBody";
import { PostGrid } from "@/features/blog/components/PostCard";
import { PostMeta } from "@/features/blog/components/PostMeta";
import { postFont } from "@/features/blog/fonts";
import { getPost, listPosts } from "@/features/blog/queries";
import { MarketingNav } from "@/features/marketing/components/HeroSection";
import { LandingMotion } from "@/features/marketing/components/LandingMotion";
import { MarketingFooter } from "@/features/marketing/components/MarketingFooter";
import { tvFonts } from "@/features/marketing/lib/fonts";

export const viewport: Viewport = { themeColor: "#F4F3EF" };
export const dynamic = "force-dynamic";

type Props = { params: { slug: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await getPost(params.slug);
  if (!post) return { title: { absolute: "Not found | TradeVantage" } };
  const description = post.subtitle || undefined;
  const images = post.coverUrl ? [post.coverUrl] : undefined;
  return {
    title: { absolute: `${post.title} | TradeVantage` },
    description,
    authors: [{ name: post.author }],
    alternates: { canonical: `https://tradevantage.gg/blog/${post.slug}` },
    openGraph: { title: post.title, description, type: "article", siteName: "TradeVantage", publishedTime: post.publishedAt ?? undefined, modifiedTime: post.updatedAt, images },
    twitter: { card: images ? "summary_large_image" : "summary", title: post.title, description, images },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const [post, posts] = await Promise.all([getPost(params.slug), listPosts()]);
  if (!post) notFound();
  const more = posts.filter((p) => p.slug !== post.slug).slice(0, 3);
  return (
    <main id="top" className={`tv-landing min-h-screen bg-tv-paper text-tv-ink ${tvFonts} ${postFont}`}>
      <LandingMotion />
      <MarketingNav home="/" />
      <div aria-hidden className="tv-progress" />
      <article className="tv-article tv-fade px-4 pb-24 pt-28 sm:px-6 md:pt-40">
        <header className="mx-auto mb-10 max-w-[680px] md:mb-12">
          <h1 className="text-balance text-[38px] font-semibold leading-[1.05] tracking-[-0.035em] md:text-[56px]">{post.title}</h1>
          {post.subtitle && <p className="mt-5 text-[20px] leading-[1.4] text-tv-mute md:text-[23px]">{post.subtitle}</p>}
          <div className="mt-8 flex items-center justify-between gap-4 border-y border-tv-stone py-4">
            <PostMeta post={post} />
            <CopyLink />
          </div>
        </header>
        <div className="tv-post">
          <PostBody nodes={post.body.content} />
        </div>
        {post.coverChart != null && (
          <p className="mx-auto mt-12 max-w-[680px] text-[13px] text-tv-mutedesk">
            Charts by{" "}
            <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer" className="underline underline-offset-2">
              TradingView
            </a>
          </p>
        )}
      </article>
      {more.length > 0 && (
        <section className="border-t border-tv-stone px-4 pb-28 pt-16 md:px-8">
          <div className="mx-auto max-w-[1176px]">
            <h2 className="mb-10 text-[30px] font-semibold tracking-[-0.03em] md:text-[36px]">More posts</h2>
            <PostGrid posts={more} />
          </div>
        </section>
      )}
      <MarketingFooter snapshot={false} />
    </main>
  );
}
