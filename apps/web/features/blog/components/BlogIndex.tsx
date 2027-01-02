"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { MarketTabs } from "@/features/blog/components/MarketTabs";
import { FeaturedPost, PostGrid } from "@/features/blog/components/PostCard";
import { SortMenu } from "@/features/blog/components/SortMenu";
import { browse, browseHref, type Query } from "@/features/blog/lib/browse";
import type { PostSummary } from "@/features/blog/types";

type WithTransition = Document & { startViewTransition?: (run: () => void) => { ready: Promise<void> } };

/** Fades from one set of posts to the next, where the browser can and the reader wants motion. */
function crossfade(change: () => void) {
  const doc = document as WithTransition;
  if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  // A quick second click cancels the first fade, which the browser reports as an error. The change itself still lands.
  doc.startViewTransition(() => flushSync(change)).ready.catch(() => {});
}

export function BlogIndex({ posts, query }: { posts: PostSummary[]; query: Query }) {
  const [picked, setPicked] = useState(query);
  const { markets, market, sort, q, shown } = browse(posts, picked);
  const [first, ...rest] = shown;
  const results = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // The page's observer only knows the cards it loaded with, so cards that arrive later are shown here.
  const key = shown.map((p) => p.slug).join();
  const loaded = useRef(key);
  useEffect(() => {
    if (loaded.current === key) return;
    loaded.current = "";
    results.current?.querySelectorAll("[data-reveal]:not([data-in])").forEach((el) => el.setAttribute("data-in", ""));
  }, [key]);

  const pick = (change: Query) => {
    const next = { market, sort, q, ...change };
    setPicked(next);
    window.history.replaceState(null, "", browseHref(next));
  };
  const clear = () => {
    pick({ q: "", market: null });
    input.current?.focus();
  };

  return (
    <>
      <div className="tv-bar relative z-20 mt-8 flex flex-col gap-3 md:mt-10 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        {markets.length > 1 ? <MarketTabs markets={markets} value={market} onPick={(m) => crossfade(() => pick({ market: m }))} /> : <span />}
        <div className="flex gap-2">
          <label className="tv-search relative flex h-11 min-w-0 flex-1 items-center rounded-full border border-tv-stone transition-colors duration-200 focus-within:border-tv-ink hover:border-tv-ink lg:flex-none">
            <svg viewBox="0 0 20 20" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden className="ml-4 shrink-0">
              <circle cx={9} cy={9} r={5.5} />
              <path d="M13.2 13.2L17 17" />
            </svg>
            {/* 16px: under that, iPhones zoom the page when it is tapped. */}
            <input ref={input} type="search" aria-label="Search posts" placeholder="Search" value={q} onChange={(e) => pick({ q: e.target.value })} onKeyDown={(e) => e.key === "Escape" && pick({ q: "" })} className="h-full w-full min-w-0 bg-transparent px-3 text-[16px] !outline-none placeholder:text-tv-mute [&::-webkit-search-cancel-button]:hidden" />
            <button type="button" aria-label="Clear search" tabIndex={q ? 0 : -1} data-on={q ? "" : undefined} onClick={() => { pick({ q: "" }); input.current?.focus(); }} className="tv-clear mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center !rounded-full hover:bg-tv-shadow">
              <svg viewBox="0 0 16 16" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </label>
          <SortMenu value={sort} onPick={(s) => crossfade(() => pick({ sort: s }))} />
        </div>
      </div>

      <p role="status" className="sr-only">
        {shown.length} {shown.length === 1 ? "post" : "posts"}
      </p>
      <div ref={results} className="mt-8 md:mt-10">
        {first ? (
          <>
            <FeaturedPost key={first.slug} post={first} />
            {rest.length > 0 && (
              <div className="mt-16 border-t border-tv-stone pt-14 md:mt-20">
                <PostGrid posts={rest} />
              </div>
            )}
          </>
        ) : (
          <div className="tv-swap py-24 text-center">
            <p className="text-[24px] font-semibold tracking-[-0.02em] md:text-[30px]">No posts found</p>
            <button type="button" onClick={clear} className="tv-btn tv-btn-line mt-6 !rounded-full">
              Show all posts
            </button>
          </div>
        )}
      </div>
    </>
  );
}
