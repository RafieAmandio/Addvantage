import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, it, expect, vi } from "vitest";
import { fakeBingx } from "./fake-bingx.js";
import { ALLOWED_PATHS, PATHS, createBingxClient, parseJson, sign, signedQuery } from "../bingx.client.js";
import { DAY, checkPermissions, fetchClosedTrades, fromPosition, spotRoundTrips, swapPositions, windows, type SpotOrder } from "../bingx.import.js";

describe("signature", () => {
  it("matches the worked example in the BingX docs", () => {
    // docs: Signature Authentication, "Parameters sent via query string example"
    const secret = "mheO6dR8ovSsxZQCOYEFCtelpuxcWGTfHw7te326y6jOwq5WpvFQ9JNljoTwBXZGv5It07m9RXSPpDQEK2w";
    expect(sign(secret, "symbol=BTC-USDT&timestamp=1667872120843&side=LONG&leverage=6")).toBe("4f581ecdb1fa09b9d6e57886b6f70cffed17f82b93399722939e49a38edec2bf");
  });

  it("sorts params, adds recvWindow and timestamp, signs exactly what it sends", () => {
    const q = signedQuery({ symbol: "BTC-USDT", pageIndex: 0 }, "s3cret", 1700000000000);
    const [qs, sig] = q.split("&signature=");
    expect(qs).toBe("pageIndex=0&recvWindow=5000&symbol=BTC-USDT&timestamp=1700000000000");
    expect(sig).toBe(sign("s3cret", qs!));
  });

  it("refuses values that could smuggle extra params into the signed string", () => {
    expect(() => signedQuery({ symbol: "BTC-USDT&side=SELL" }, "s", 1)).toThrow(/Unsafe/);
  });

  it("keeps int64 ids exact", () => {
    expect(parseJson('{"orderId":1740024869126471680,"x":[1234567890123456789]}')).toEqual({ orderId: "1740024869126471680", x: ["1234567890123456789"] });
  });
});

describe("read-only client", () => {
  it("only ever sends GET to allowlisted paths, with the key in a header and never the secret", async () => {
    const now = Date.UTC(2026, 10, 3);
    const b = fakeBingx({
      [PATHS.swapFills]: () => ({ fill_orders: [{ symbol: "BTC-USDT" }] }),
      [PATHS.swapPositions]: () => [],
      [PATHS.spotOrders]: () => ({ orders: [] }),
      [PATHS.permissions]: () => ({ permissions: [2] }),
    });
    const c = createBingxClient({ apiKey: "KEYKEYKEYKEY1234", secret: "SECRETSECRET9876", fetch: b.fetch, gapMs: 0 });
    await c.get(PATHS.permissions);
    await fetchClosedTrades(c, { fillsFrom: now - 365 * DAY, positionsFrom: now - 365 * DAY, spotFrom: now - 365 * DAY, to: now });
    expect(b.calls.length).toBeGreaterThan(20);
    for (const call of b.calls) {
      expect(call.method).toBe("GET");
      expect(ALLOWED_PATHS.has(call.path)).toBe(true);
      expect(call.headers["X-BX-APIKEY"]).toBe("KEYKEYKEYKEY1234");
      expect(call.q.toString()).not.toContain("SECRETSECRET9876");
    }
    await expect(c.get("/openApi/swap/v2/trade/order")).rejects.toThrow(/not allowed/);
    await expect(c.get("/openApi/wallets/v1/capital/withdraw/apply")).rejects.toThrow(/not allowed/);
  });

  it("allowlist is GET read endpoints only, and no other BingX path appears anywhere in this feature", () => {
    expect([...ALLOWED_PATHS].sort()).toEqual([
      "/openApi/spot/v1/trade/historyOrders",
      "/openApi/swap/v2/trade/allFillOrders",
      "/openApi/swap/v2/trade/positionHistory",
      "/openApi/v1/account/apiPermissions",
    ]);
    const dir = path.resolve(__dirname, "..");
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts"))) {
      const src = readFileSync(path.join(dir, f), "utf8");
      for (const m of src.match(/\/openApi\/[A-Za-z0-9/]+/g) ?? []) expect(ALLOWED_PATHS.has(m), `${f}: ${m}`).toBe(true);
      expect(src, f).not.toMatch(/method:\s*"(POST|PUT|DELETE|PATCH)"/);
    }
  });

  it("surfaces BingX error codes", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ code: 100413, msg: "Incorrect apiKey" }), { status: 200 }));
    const c = createBingxClient({ apiKey: "k", secret: "s", fetch: fetch as unknown as typeof globalThis.fetch, gapMs: 0 });
    await expect(c.get(PATHS.permissions)).rejects.toMatchObject({ code: 100413 });
  });
});

describe("permissions", () => {
  it("accepts read only", () => {
    expect(checkPermissions({ apiKey: "x", permissions: [2], ipAddresses: [] })).toEqual({ ok: true });
    expect(checkPermissions({ enableReading: true, enableFutures: false, enableSpotAndMarginTrading: false, enableWithdrawals: false })).toEqual({ ok: true });
  });

  it("rejects a key that can trade or withdraw, and says which", () => {
    const r = checkPermissions({ permissions: [1, 2, 3, 5] });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/spot trading, futures trading, withdraw/);
    expect(checkPermissions({ enableReading: true, enableFutures: true }).ok).toBe(false);
    expect(checkPermissions({ enableReading: true, enableWithdrawals: true }).ok).toBe(false);
    expect(checkPermissions({ permissions: [2, 4] }).ok).toBe(false);
  });

  it("fails closed when the permissions cannot be read", () => {
    expect(checkPermissions(null).ok).toBe(false);
    expect(checkPermissions({ something: "else" }).ok).toBe(false);
    expect(checkPermissions({ permissions: [] }).ok).toBe(false); // no read
  });
});

describe("windows and paging", () => {
  it("splits a year into 90-day windows that cover it exactly", () => {
    const w = windows(0, 365 * DAY, 90 * DAY);
    expect(w).toHaveLength(5);
    expect(w[0]).toEqual([0, 90 * DAY]);
    expect(w.at(-1)).toEqual([360 * DAY, 365 * DAY]);
    for (let i = 1; i < w.length; i++) expect(w[i]![0]).toBe(w[i - 1]![1]);
    expect(windows(5, 5, DAY)).toEqual([]);
  });

  it("reads every positionHistory page of every window, never asking for more than 90 days", async () => {
    const pos = (i: number) => ({ positionId: `p${i}`, symbol: "BTC-USDT", positionSide: "LONG", positionAmt: "1", avgPrice: "100", avgClosePrice: "101", openTime: 1, updateTime: 2 });
    const b = fakeBingx({
      // First window has 1000 + 3 rows (two pages), the rest one row each.
      [PATHS.swapPositions]: (q) => {
        expect(Number(q.get("endTime")) - Number(q.get("startTime"))).toBeLessThanOrEqual(90 * DAY);
        expect(q.get("pageSize")).toBe("1000");
        const first = Number(q.get("startTime")) === 0;
        const page = Number(q.get("pageIndex"));
        if (first) return page === 0 ? Array.from({ length: 1000 }, (_, i) => pos(i)) : page === 1 ? [pos(1000), pos(1001), pos(1002)] : [];
        return [pos(5000 + Number(q.get("startTime")) / DAY)];
      },
    });
    const c = createBingxClient({ apiKey: "k", secret: "s", fetch: b.fetch, gapMs: 0 });
    const rows = await swapPositions(c, "BTC-USDT", 0, 365 * DAY);
    expect(rows).toHaveLength(1003 + 4);
    const first = b.calls.filter((x) => x.q.get("startTime") === "0").map((x) => x.q.get("pageIndex"));
    expect(first).toEqual(["0", "1"]); // stopped on the short page
  });

  it("finds perp symbols from fills in 30-day windows and spot orders page by page", async () => {
    const b = fakeBingx({
      [PATHS.swapFills]: (q) => {
        expect(Number(q.get("endTs")) - Number(q.get("startTs"))).toBeLessThanOrEqual(30 * DAY);
        return { fill_orders: Number(q.get("startTs")) === 0 ? [{ symbol: "ETH-USDT" }, { symbol: "BTC-USDT" }] : [{ symbol: "BTC-USDT" }] };
      },
      [PATHS.swapPositions]: () => [],
      [PATHS.spotOrders]: (q) => {
        expect(q.get("status")).toBe("FILLED");
        return { orders: Number(q.get("pageIndex")) === 1 && q.get("startTime") === "0" ? Array.from({ length: 100 }, () => ({})) : [] };
      },
    });
    const c = createBingxClient({ apiKey: "k", secret: "s", fetch: b.fetch, gapMs: 0 });
    await fetchClosedTrades(c, { fillsFrom: 0, positionsFrom: 0, spotFrom: 0, to: 60 * DAY });
    expect(b.calls.filter((x) => x.path === PATHS.swapFills)).toHaveLength(2);
    expect(new Set(b.calls.filter((x) => x.path === PATHS.swapPositions).map((x) => x.q.get("symbol")))).toEqual(new Set(["BTC-USDT", "ETH-USDT"]));
    expect(b.calls.filter((x) => x.path === PATHS.spotOrders && x.q.get("startTime") === "0").map((x) => x.q.get("pageIndex"))).toEqual(["1", "2"]);
  });
});

describe("mapping", () => {
  it("maps a closed short position, fees as a positive cost", () => {
    const t = fromPosition({
      positionId: "1861675561156571136", symbol: "LTC-USDT", positionSide: "SHORT", positionAmt: "30.0", closePositionAmt: "30.0", closeAllPositions: true,
      avgPrice: "129.48", avgClosePrice: "95.18", realizedProfit: "1029", netProfit: "1025.74", positionCommission: "-0.3369965", totalFunding: "-2.92", openTime: 1732693017000, updateTime: 1733310292000,
    })!;
    expect(t).toMatchObject({ externalId: "1861675561156571136", symbol: "LTC/USDT", side: "sell", entry: 129.48, exit: 95.18, size: 30, pnl: 1025.74 });
    expect(t.fees).toBeCloseTo(3.2569965, 9);
    expect(t.closedAt.toISOString()).toBe(new Date(1733310292000).toISOString());
  });

  it("skips positions still partly open", () => {
    expect(fromPosition({ positionId: "1", symbol: "BTC-USDT", positionSide: "LONG", positionAmt: "1", avgPrice: "1", avgClosePrice: "1", openTime: 1, updateTime: 2, closeAllPositions: false })).toBeNull();
  });

  it("groups spot orders into round trips, coin fees out of the holding", () => {
    const o = (id: number, side: string, qty: string, quote: string, t: number, fee = "0", feeAsset = "USDT"): SpotOrder => ({
      symbol: "SOL-USDT", orderId: String(id), side, status: "FILLED", executedQty: qty, cummulativeQuoteQty: quote, fee, feeAsset, time: t, updateTime: t,
    });
    const trips = spotRoundTrips([
      o(9, "SELL", "1", "150", 1), // sold coins bought before the window: skipped
      o(10, "BUY", "2", "200", 10, "-0.002", "SOL"),
      o(11, "BUY", "1", "110", 11, "-0.11"),
      o(12, "SELL", "1.5", "180", 12),
      o(13, "SELL", "1.498", "170", 13, "-0.17"),
      o(14, "BUY", "1", "120", 20), // still held: not imported
    ]);
    expect(trips).toHaveLength(1);
    const t = trips[0]!;
    expect(t.externalId).toBe("spot:10");
    expect(t.entry).toBeCloseTo(310 / 3, 9);
    expect(t.size).toBe(3);
    expect(t.fees).toBeCloseTo(0.2 + 0.11 + 0.17, 9);
    // Received 350 for 2.998 of 3 coins, less fees.
    expect(t.pnl).toBeCloseTo(350 - 310 * (2.998 / 3) - 0.48, 9);
  });
});
