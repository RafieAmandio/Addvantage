import assert from "node:assert/strict";
import { test } from "node:test";
import { BAR_SYMBOLS, adapterFor } from "./sync-bars";

test("daily candles: crypto keeps weekends, indices drop them", async (t) => {
  const days = ["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"]; // Fri to Mon
  const v = days.map(() => 100);
  const body = { chart: { result: [{ timestamp: days.map((d) => Date.parse(d) / 1000), indicators: { quote: [{ open: v, high: v, low: v, close: v }] } }] } };
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => (urls.push(url), new Response(JSON.stringify(body))));
  const daily = async (symbol: string) =>
    (await adapterFor(symbol).fetchBars({ symbol, interval: "1d", from: new Date(days[0]!), to: new Date(days[3]!) })).map((b) => b.ts.slice(0, 10));

  assert.deepEqual(await daily("BTC/USD"), days);
  assert.deepEqual(await daily("SPX"), [days[0], days[3]]);
  assert.match(urls[0]!, /BTC-USD/);
  assert.ok(BAR_SYMBOLS.includes("BTC/USD") && BAR_SYMBOLS.includes("ETH/USD"));
});
