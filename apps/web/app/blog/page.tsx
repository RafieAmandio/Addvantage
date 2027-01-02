import type { Metadata, Viewport } from "next";
import "@/features/marketing/landing.css";
import "@/features/blog/post.css";
import { BlogIndex } from "@/features/blog/components/BlogIndex";
import type { Query } from "@/features/blog/lib/browse";
import { listPosts } from "@/features/blog/queries";
import { MarketingNav } from "@/features/marketing/components/HeroSection";
import { LandingMotion } from "@/features/marketing/components/LandingMotion";
import { MarketingFooter } from "@/features/marketing/components/MarketingFooter";
import { tvFonts } from "@/features/marketing/lib/fonts";

const description = "Market notes, charts and lessons from the TradeVantage desk.";

export const metadata: Metadata = {
  title: { absolute: "Blog | TradeVantage" },
  description,
  alternates: { canonical: "https://tradevantage.gg/blog" },
  openGraph: { title: "Blog | TradeVantage", description, type: "website", siteName: "TradeVantage" },
};

export const viewport: Viewport = { themeColor: "#F4F3EF" };
// New posts show at once; the API caches the list.
export const dynamic = "force-dynamic";

type Props = { searchParams: Query };

export default async function BlogPage({ searchParams }: Props) {
  const posts = await listPosts();
  return (
    <main id="top" className={`tv-landing flex min-h-screen flex-col bg-tv-paper text-tv-ink ${tvFonts}`}>
      <LandingMotion />
      <MarketingNav home="/" />
      <div className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-28 pt-28 md:px-8 md:pt-36">
        <h1 className="text-[48px] font-semibold leading-none tracking-[-0.04em] md:text-[72px]">Blog</h1>
        {posts.length > 0 ? <BlogIndex posts={posts} query={searchParams} /> : <p className="mt-12 text-[17px] text-tv-mute">No posts yet.</p>}
      </div>
      <MarketingFooter snapshot={false} />
    </main>
  );
}
