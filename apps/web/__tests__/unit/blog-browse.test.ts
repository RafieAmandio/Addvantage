import { expect, it } from "vitest";
import { browse, browseHref } from "@/features/blog/lib/browse";
import type { PostSummary } from "@/features/blog/types";

const post = (slug: string, symbol: string | null, readingMinutes: number) => ({ slug, readingMinutes, coverChart: symbol && { symbol } }) as PostSummary;
const posts = [post("gold", "XAU/USD", 4), post("btc", "BTC/USD", 2), post("rules", null, 1), post("euro", "EUR/USD", 3), post("silver", "XAG/USD", 2)];
const slugs = (q: object) => browse(posts, q).shown.map((p) => p.slug);

it("filters by market, sorts, and ignores what it does not know", () => {
  expect(browse(posts, {}).markets).toEqual(["forex", "commodity", "crypto"]);
  expect(slugs({ market: "commodity", sort: "oldest" })).toEqual(["silver", "gold"]);
  expect(slugs({ sort: "shortest" })).toEqual(["rules", "btc", "silver", "euro", "gold"]);
  expect(slugs({ q: " Gold" })).toEqual(["gold"]);
  expect(slugs({ q: "commodities xag" })).toEqual(["silver"]);
  expect(slugs({ q: "bitcoin", market: "forex" })).toEqual([]);
  expect(slugs({ market: "index", sort: ["x"] })).toEqual(posts.map((p) => p.slug));
  expect(browseHref({ market: "crypto", sort: "oldest" })).toBe("/blog?market=crypto&sort=oldest");
  expect(browseHref({ market: null, sort: "newest", q: "" })).toBe("/blog");
});
