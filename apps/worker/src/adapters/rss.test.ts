import { test } from "node:test";
import assert from "node:assert/strict";
import { FEEDS, FX_RELEVANT, pageText, parseFeed, type RssItem } from "./rss";
import { normalizeAffects } from "../pipeline/persist";

const rss2 = `<?xml version="1.0"?><rss><channel>
<item><title>Pound tests fresh 20-month lows</title><description><![CDATA[<p>The British Pound (GBP) reversed.</p>]]></description>
<link>https://www.fxstreet.com/news/a</link><guid>a-1</guid><pubDate>Wed, 16 Dec 2026 10:59:59 GMT</pubDate></item>
<item><title>Google Cloud enters transition</title><link>https://x/b</link><pubDate>Wed, 16 Dec 2026 11:00:00 GMT</pubDate></item>
</channel></rss>`;

const rdf = `<?xml version="1.0"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<item rdf:about="https://www.ecb.europa.eu/press/pr/x.en.html"><title> Monetary policy decisions </title><link>https://www.ecb.europa.eu/press/pr/x.en.html</link><dc:date>2026-12-14T16:00:00+01:00</dc:date></item>
</rdf:RDF>`;

test("parseFeed reads RSS 2.0 with HTML descriptions and RDF with dc:date", () => {
  const a = parseFeed(rss2);
  assert.equal(a.length, 2);
  assert.equal(a[0]!.description, "The British Pound (GBP) reversed.");
  assert.equal(a[0]!.guid, "a-1");
  assert.equal(a[0]!.date, Date.parse("2026-12-16T10:59:59Z"));
  const b = parseFeed(rdf);
  assert.equal(b[0]!.title, "Monetary policy decisions");
  assert.equal(b[0]!.date, Date.parse("2026-12-14T15:00:00Z"));
});

const item = (title: string, link = "https://x/y.htm", description = ""): RssItem => ({ title, link, description, guid: "", date: null });
const feed = (code: string) => FEEDS.find((f) => f.code === code)!;

test("feed filters keep policy and FX items, drop the noise", () => {
  assert.ok(FX_RELEVANT.test("Gold slips as US Dollar hits 21-month high"));
  assert.ok(feed("FXE").keep(item("U.S. Dollar Retreats As Traders Focus On BoE, ECB Decisions")));
  assert.ok(!feed("FXE").keep(item("Quantum Stocks IONQ and RGTI Trigger Breakouts")));
  assert.ok(feed("FXE").headlineOnly);
  assert.ok(!FX_RELEVANT.test("Google Cloud dedicated enters transition phase"));
  assert.ok(feed("ECB").keep(item("Monetary policy decisions")));
  assert.ok(!feed("ECB").keep(item("ECB selects design for new euro banknotes")));
  assert.ok(!feed("BOJ").keep(item("Statement on Monetary Policy", "https://boj/x.xlsx")));
  assert.ok(feed("BOJ").keep(item("Statement on Monetary Policy", "https://boj/x.htm")));
  assert.ok(!feed("FJ").keep(item("FinancialJuice: HSBC: The EUR - FJElite")));
  assert.ok(feed("FJ").keep(item("FinancialJuice: US CPI 3.1% vs 3.0% expected")));
  assert.ok(!feed("ILV").keep(item("Bitcoin falls with the dollar", "https://investinglive.com/cryptocurrency/x")));
});

test("pageText strips chrome and keeps the article", () => {
  const html = `<html><body><nav>Menu</nav><main><h1>Rate decision</h1><p>The Governing Council  decided.</p></main><footer>x</footer><script>1</script></body></html>`;
  assert.equal(pageText(html), "Rate decision The Governing Council decided.");
});

test("normalizeAffects stores one spelling per pair", () => {
  assert.deepEqual(normalizeAffects(["EUR/USD", "eurusd", "SPX", " gbp-usd ", "EUR"]), ["EURUSD", "SPX", "GBPUSD", "EUR"]);
});
