import * as cheerio from "cheerio";
import { fetchText } from "../lib/http";
import { dedupeByExternalId, type AdapterContext, type Candidate, type SourceAdapter } from "./base";

/**
 * Generic RSS adapter for primary sources (central bank press releases) and FX desks
 * (FXStreet, InvestingLive, FinancialJuice). Each feed gets a relevance filter and a per-poll
 * cap: every kept item costs one rephrase call on the shared LLM plan, so the noisy feeds
 * only pass FX-relevant headlines, newest first.
 */

export interface RssItem {
  title: string;
  description: string;
  link: string;
  guid: string;
  date: number | null;
}

interface FeedConfig {
  code: string;
  name: string;
  url: string;
  /** Keep an item? Runs on title, description and link. */
  keep: (i: RssItem) => boolean;
  /** Max items handed to the pipeline per poll. */
  cap: number;
  maxAgeHours: number;
  /** Fetch the linked page and use its text (central banks publish title-only feeds). */
  fetchPage?: boolean;
  /** Pairs this source always moves; overrides the LLM's affects (exact tags the pair pages match). */
  affects?: string[];
  title?: (t: string) => string;
  /** The feed's description is junk (FXEmpire puts the section name there): send the headline alone. */
  headlineOnly?: boolean;
}

/** Words that make a wire headline matter for FX, metals or rates. */
export const FX_RELEVANT =
  /\b(EUR|USD|GBP|JPY|AUD|NZD|CAD|CHF|CNY|CNH|DXY|dollar|euro|pound|sterling|yen|yuan|franc|aussie|kiwi|loonie|forex|FX|gold|silver|oil|crude|brent|WTI|Fed|FOMC|ECB|BoE|BOJ|RBA|RBNZ|BoC|SNB|PBoC|Powell|Lagarde|Bailey|Ueda|Macklem|CPI|inflation|PCE|payrolls|NFP|jobless|unemployment|GDP|PMI|retail sales|yields?|treasur(y|ies)|bunds?|gilts?|JGBs?|rate (cut|hike|decision)|tariffs?|intervention)\b/i;

const CB_POLICY = /monetary policy|interest rate|policy rate|bank rate|federal funds|FOMC|MPC|press conference|statement|minutes|account of|summary of (opinions|deliberations)|outlook|speech|testimony|interview|governor|president|chair|economic bulletin|financial stability/i;

export const FEEDS: FeedConfig[] = [
  {
    code: "FED",
    name: "Federal Reserve — Press releases",
    url: "https://www.federalreserve.gov/feeds/press_all.xml",
    keep: (i) => CB_POLICY.test(i.title) && !/enforcement|terminat|application|approv/i.test(i.title),
    cap: 3,
    maxAgeHours: 48,
    fetchPage: true,
    affects: ["DXY", "EURUSD", "USDJPY", "GBPUSD", "XAUUSD", "SPX"],
  },
  {
    code: "ECB",
    name: "European Central Bank — Press",
    url: "https://www.ecb.europa.eu/rss/press.html",
    keep: (i) => CB_POLICY.test(i.title) && !/banknote|supervis|appointment/i.test(i.title),
    cap: 3,
    maxAgeHours: 48,
    fetchPage: true,
    affects: ["EURUSD", "EURGBP", "EURJPY"],
  },
  {
    code: "BOE",
    name: "Bank of England — News",
    url: "https://www.bankofengland.co.uk/rss/news",
    keep: (i) => CB_POLICY.test(`${i.title} ${i.description}`) && !/PRA|prudential|insur|reinsur|resilience|banknote/i.test(i.title),
    cap: 3,
    maxAgeHours: 48,
    fetchPage: true,
    affects: ["GBPUSD", "EURGBP", "GBPJPY"],
  },
  {
    code: "BOJ",
    name: "Bank of Japan — What's new",
    url: "https://www.boj.or.jp/en/rss/whatsnew.xml",
    // Most of this feed is statistics spreadsheets; keep policy pages only.
    keep: (i) => CB_POLICY.test(i.title) && /\.htm/i.test(i.link),
    cap: 3,
    maxAgeHours: 48,
    fetchPage: true,
    affects: ["USDJPY", "EURJPY", "GBPJPY"],
  },
  {
    code: "BOC",
    name: "Bank of Canada — Press releases",
    url: "https://www.bankofcanada.ca/content_type/press-releases/feed/",
    keep: (i) => (CB_POLICY.test(`${i.title} ${i.description}`) || /policy rate|overnight rate/i.test(i.title)) && !/challenge|finalist|banknote|museum/i.test(i.title),
    cap: 3,
    maxAgeHours: 48,
    fetchPage: true,
    affects: ["USDCAD", "CADJPY"],
  },
  {
    // Replaces FXStreet, which refuses requests from servers (403). Article pages render in the
    // browser, so the headline is all the worker can read, as with FinancialJuice.
    code: "FXE",
    name: "FXEmpire Forecasts",
    url: "https://www.fxempire.com/api/v1/en/articles/rss/forecasts",
    keep: (i) => FX_RELEVANT.test(i.title),
    cap: 3,
    maxAgeHours: 6,
    headlineOnly: true,
  },
  {
    code: "ILV",
    name: "InvestingLive (ForexLive)",
    url: "https://investinglive.com/feed/",
    keep: (i) => !/\/(education|cryptocurrency|stocks?)\//i.test(i.link) && FX_RELEVANT.test(i.title),
    cap: 3,
    maxAgeHours: 6,
  },
  {
    code: "FJ",
    name: "FinancialJuice — Squawk",
    url: "https://www.financialjuice.com/feed.ashx?xy=rss",
    // FJElite items are paywalled research teasers.
    keep: (i) => !/FJElite/i.test(i.title) && FX_RELEVANT.test(i.title),
    cap: 3,
    maxAgeHours: 6,
    title: (t) => t.replace(/^FinancialJuice:\s*/i, ""),
  },
];

const text = (s: string) =>
  cheerio
    .load(s)
    .text()
    .replace(/\s+/g, " ")
    .trim();

/** RSS 2.0 and RSS 1.0 (RDF) items. */
export function parseFeed(xml: string): RssItem[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  return $("item")
    .toArray()
    .map((el) => {
      const $i = $(el);
      const get = (t: string) => $i.children(t).first().text().trim();
      const date = get("pubDate") || get("dc\\:date");
      const t = Date.parse(date);
      return {
        title: text(get("title")),
        description: text(get("description")),
        link: get("link") || $i.attr("rdf:about") || "",
        guid: get("guid"),
        date: Number.isFinite(t) ? t : null,
      };
    })
    .filter((i) => i.title.length > 0);
}

/** Main text of a press release page, best effort. */
export function pageText(html: string): string {
  const $ = cheerio.load(html);
  $("script, style, nav, header, footer, aside, form, noscript").remove();
  // .text() runs block elements together ("decisionThe"); pad them first.
  $("p, div, li, br, td, h1, h2, h3, h4, h5, h6").append(" ");
  const main = $("main, article, #content, #article, .content").first();
  return (main.length ? main : $("body")).text().replace(/\s+/g, " ").trim().slice(0, 4000);
}

export class RssAdapter implements SourceAdapter {
  readonly code: string;
  readonly name: string;
  constructor(private readonly feed: FeedConfig) {
    this.code = feed.code;
    this.name = feed.name;
  }

  async fetch(ctx: AdapterContext): Promise<Candidate[]> {
    const f = this.feed;
    const items = parseFeed(await fetchText(f.url, { accept: "application/rss+xml, application/xml, text/xml" }));
    const cutoff = Date.now() - f.maxAgeHours * 3_600_000;
    const kept = items
      .filter((i) => (i.date === null || i.date >= cutoff) && f.keep(i))
      .sort((a, b) => (b.date ?? 0) - (a.date ?? 0))
      .slice(0, f.cap);

    const out: Candidate[] = [];
    for (const i of kept) {
      const title = f.title ? f.title(i.title) : i.title;
      let body = f.headlineOnly ? "" : i.description;
      if (f.fetchPage && i.link && !/\.(pdf|xlsx?|csv|zip)$/i.test(i.link)) {
        try {
          body = pageText(await fetchText(i.link, { retries: 1 })) || body;
        } catch (err) {
          ctx.logger.warn({ code: f.code, link: i.link, err: String(err) }, "rss: page fetch failed, using feed text");
        }
      }
      out.push({
        externalId: `${f.code.toLowerCase()}:${i.guid || i.link || title}`,
        sourceUrl: i.link,
        // Name the source in the text: it tells the rephrase desk how much weight the item carries
        // and lifts terse headlines over the pipeline's 60-char floor.
        rawText: [`${f.name}: ${title}`, body.slice(0, 3000)].filter(Boolean).join("\n"),
        occurredAt: i.date ? new Date(i.date).toISOString() : undefined,
        ...(f.affects ? { canonicalAffects: f.affects } : {}),
      });
    }
    ctx.logger.debug({ code: f.code, feed: items.length, kept: out.length }, "rss filter summary");
    return dedupeByExternalId(out);
  }
}
