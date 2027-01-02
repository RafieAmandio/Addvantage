import { FOREX_PAIRS } from "@tradevantage/shared";
import type { PostSummary } from "@/features/blog/types";

export const MARKETS = { forex: "Forex", commodity: "Commodities", index: "Indices", crypto: "Crypto" } as const;
export type Market = keyof typeof MARKETS;
export const SORTS = { newest: "Newest", oldest: "Oldest", shortest: "Shortest read" } as const;
export type Sort = keyof typeof SORTS;

/** Raw, as an address may hold anything. */
export type Query = { market?: unknown; sort?: unknown; q?: unknown };

const PAIRS = new Map<string, { group: string; label: string }>([...FOREX_PAIRS.map((p) => [p.symbol, p] as const), ["BTC/USD", { group: "crypto", label: "Bitcoin" }], ["ETH/USD", { group: "crypto", label: "Ethereum" }]]);

const symbolOf = (post: PostSummary) => String((post.coverChart as { symbol?: unknown } | null)?.symbol ?? "");

/** The market of a post's first chart. A post without one is only under All. */
export function marketOf(post: PostSummary): Market | null {
  const group = PAIRS.get(symbolOf(post))?.group;
  if (group === "major" || group === "cross") return "forex";
  return group === "commodity" || group === "index" || group === "crypto" ? group : null;
}

/** Every word must be somewhere in the title, subtitle, author or market ("gold" finds XAU/USD). */
function matches(post: PostSummary, words: string[]): boolean {
  const symbol = symbolOf(post);
  const market = marketOf(post);
  const text = [post.title, post.subtitle, post.author, symbol, PAIRS.get(symbol)?.label, market && MARKETS[market]].join(" ").toLowerCase();
  return words.every((w) => text.includes(w));
}

/** What the page shows for an address like /blog?market=crypto&sort=oldest. Values it does not know count as not set. */
export function browse(posts: PostSummary[], query: Query) {
  const markets = (Object.keys(MARKETS) as Market[]).filter((m) => posts.some((p) => marketOf(p) === m));
  const market = markets.find((m) => m === query.market) ?? null;
  const sort = (Object.keys(SORTS) as Sort[]).find((s) => s === query.sort) ?? "newest";
  // The API sends them newest first.
  const q = typeof query.q === "string" ? query.q : "";
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = posts.filter((p) => (!market || marketOf(p) === market) && matches(p, words));
  if (sort === "oldest") shown.reverse();
  if (sort === "shortest") shown.sort((a, b) => a.readingMinutes - b.readingMinutes);
  return { markets, market, sort, q, shown };
}

export function browseHref({ market, sort, q }: Query): string {
  const query = new URLSearchParams();
  if (market) query.set("market", String(market));
  if (sort && sort !== "newest") query.set("sort", String(sort));
  if (q) query.set("q", String(q));
  return query.size ? `/blog?${query}` : "/blog";
}
