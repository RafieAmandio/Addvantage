import { describe, it, expect, vi, beforeEach } from "vitest";
import { env } from "@/config/env.js";
import { AppError } from "@/core/errors/index.js";
import { createBingxClient, PATHS } from "../bingx.client.js";
import { decrypt, encrypt } from "../exchange.crypto.js";
import { fakeBingx } from "./fake-bingx.js";

// In-memory Prisma: just the calls the exchange and journal repositories make.
type Rec = Record<string, unknown> & { id: string };
const db = vi.hoisted(() => ({ trades: [] as Rec[], conns: [] as Rec[], settings: null as null | { equity: number } }));
vi.mock("@/config/database.js", () => {
  let n = 0;
  const match = (r: Rec, w: Record<string, unknown>) =>
    Object.entries(w).every(([k, v]) => (v && typeof v === "object" && "in" in v ? (v.in as unknown[]).includes(r[k]) : r[k] === v));
  return {
    prisma: {
      exchangeConnection: {
        findMany: async ({ where }: { where: Record<string, unknown> }) => db.conns.filter((c) => c.userId === where.userId || (where.OR && c.exchange === where.exchange)),
        findUnique: async ({ where }: { where: { userId_exchange: Record<string, unknown> } }) => db.conns.find((c) => match(c, where.userId_exchange)) ?? null,
        upsert: async ({ where, create, update }: { where: { userId_exchange: Record<string, unknown> }; create: Record<string, unknown>; update: Rec }) => {
          const c = db.conns.find((x) => match(x, where.userId_exchange));
          if (c) return Object.assign(c, update);
          const row = { id: `c${++n}`, createdAt: new Date(), ...create } as Rec;
          db.conns.push(row);
          return row;
        },
        update: async ({ where, data }: { where: { id: string }; data: Rec }) => Object.assign(db.conns.find((c) => c.id === where.id)!, data),
        deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
          const before = db.conns.length;
          db.conns = db.conns.filter((c) => !match(c, where));
          return { count: before - db.conns.length };
        },
      },
      journalTrade: {
        findMany: async ({ where }: { where: Record<string, unknown> }) => db.trades.filter((t) => match(t, where)),
        findFirst: async ({ where }: { where: Record<string, unknown> }) => db.trades.find((t) => match(t, where)) ?? null,
        upsert: async ({ where, create, update }: { where: { userId_source_externalId: Record<string, unknown> }; create: Record<string, unknown>; update: Rec }) => {
          const t = db.trades.find((x) => match(x, where.userId_source_externalId));
          if (t) return Object.assign(t, update);
          const row = { id: `t${++n}`, followedPlan: null, mistakes: [], notes: "", target: null, screenshotUrl: null, createdAt: new Date(), updatedAt: new Date(), ...create } as Rec;
          db.trades.push(row);
          return row;
        },
        update: async ({ where, data }: { where: { id: string }; data: Rec }) => Object.assign(db.trades.find((t) => t.id === where.id)!, data),
      },
      traderSettings: { findUnique: async () => db.settings },
    },
  };
});

import { deps, exchangeService } from "../exchange.service.js";
import { importedRisk, journalService } from "../../journal/journal.service.js";

const KEY = Buffer.alloc(32, 7).toString("base64");
const U = "user-1";
const now = Date.UTC(2026, 10, 3, 12);
const position = (id: string, over: Record<string, unknown> = {}) => ({
  positionId: id, symbol: "BTC-USDT", positionSide: "LONG", positionAmt: "0.5", closePositionAmt: "0.5", closeAllPositions: true,
  avgPrice: "96000", avgClosePrice: "97500", realizedProfit: "750", netProfit: "741.2", positionCommission: "-8.8", totalFunding: "0",
  openTime: now - 3 * 86_400_000, updateTime: now - 2 * 86_400_000, ...over,
});

let perms: unknown = { permissions: [2] };
let positions = [position("1700000000000000001"), position("1700000000000000002", { positionSide: "SHORT", avgPrice: "98000", avgClosePrice: "98400", netProfit: "-205" })];
let bingx = fakeBingx({});

beforeEach(() => {
  (env as Record<string, unknown>).EXCHANGE_KEYS_SECRET = KEY;
  db.trades = [];
  db.conns = [];
  db.settings = { equity: 10_000 };
  perms = { permissions: [2] };
  bingx = fakeBingx({
    [PATHS.permissions]: () => perms,
    [PATHS.swapFills]: () => ({ fill_orders: [{ symbol: "BTC-USDT" }] }),
    [PATHS.swapPositions]: (q) => (Number(q.get("endTime")) >= now - 86_400_000 ? positions : []),
    [PATHS.spotOrders]: () => ({ orders: [] }),
  });
  deps.client = (apiKey, secret) => createBingxClient({ apiKey, secret, fetch: bingx.fetch, gapMs: 0, now: () => now });
});

const API_KEY = "AbCdEfGhIjKlMnOpQrStUvWx1234";
const SECRET = "ZyXwVuTsRqPoNmLkJiHgFeDcBa9876543210";

describe("encryption", () => {
  it("round-trips and binds the ciphertext to its owner", () => {
    const blob = encrypt("my-secret", "u1:bingx:secret");
    expect(blob).not.toContain("my-secret");
    expect(blob.startsWith("v1.")).toBe(true);
    expect(decrypt(blob, "u1:bingx:secret")).toBe("my-secret");
    expect(encrypt("my-secret", "a")).not.toBe(encrypt("my-secret", "a")); // fresh IV
    expect(() => decrypt(blob, "u2:bingx:secret")).toThrow();
    const [v, iv, tag, ct] = blob.split(".");
    const flipped = Buffer.from(ct!, "base64");
    flipped[0]! ^= 1;
    expect(() => decrypt([v, iv, tag, flipped.toString("base64")].join("."), "u1:bingx:secret")).toThrow();
  });

  it("fails closed without a valid 32-byte key", () => {
    (env as Record<string, unknown>).EXCHANGE_KEYS_SECRET = undefined;
    expect(() => encrypt("x", "a")).toThrow(/not configured/);
    (env as Record<string, unknown>).EXCHANGE_KEYS_SECRET = Buffer.alloc(16).toString("base64");
    expect(() => encrypt("x", "a")).toThrow(/not configured/);
  });
});

describe("connect", () => {
  it("stores only ciphertext and last 4, returns no secrets", async () => {
    const v = await exchangeService.connect(U, API_KEY, SECRET);
    expect(v).toEqual({ exchange: "bingx", keyLast4: "1234", status: "active", lastSyncedAt: null, lastError: null, createdAt: expect.any(String) });
    expect(JSON.stringify(v)).not.toContain(SECRET);
    const row = db.conns[0]!;
    expect(JSON.stringify(row)).not.toContain(SECRET);
    expect(JSON.stringify(row)).not.toContain(API_KEY);
    expect(decrypt(row.apiSecretEnc as string, `${U}:bingx:secret`)).toBe(SECRET);
  });

  it("rejects a key with trading permission and saves nothing", async () => {
    perms = { permissions: [1, 2, 3] };
    await expect(exchangeService.connect(U, API_KEY, SECRET)).rejects.toThrow(/has spot trading, futures trading permission/);
    expect(db.conns).toHaveLength(0);
  });

  it("refuses to connect when encryption is not configured, before calling BingX", async () => {
    (env as Record<string, unknown>).EXCHANGE_KEYS_SECRET = undefined;
    await expect(exchangeService.connect(U, API_KEY, SECRET)).rejects.toMatchObject({ statusCode: 503 });
    expect(bingx.calls).toHaveLength(0);
  });

  it("turns a BingX auth error into a plain sentence", async () => {
    deps.client = () => createBingxClient({ apiKey: "k", secret: "s", gapMs: 0, fetch: (async () => new Response(JSON.stringify({ code: 100413, msg: "x" }))) as unknown as typeof fetch });
    await expect(exchangeService.connect(U, API_KEY, SECRET)).rejects.toThrow(/does not recognise this API key/);
  });
});

describe("sync", () => {
  it("imports closed positions as closed trades with unknown risk", async () => {
    await exchangeService.connect(U, API_KEY, SECRET);
    const r = await exchangeService.sync(U, now);
    expect(r).toMatchObject({ added: 2, updated: 0 });
    expect(r.connection.lastSyncedAt).toBe(new Date(now).toISOString());
    expect(db.trades).toHaveLength(2);
    expect(db.trades[0]).toMatchObject({ source: "bingx", externalId: "1700000000000000001", status: "closed", symbol: "BTC/USDT", side: "buy", stop: null, riskPct: null, setup: "other" });
    expect(db.trades[1]).toMatchObject({ side: "sell", pnl: -205 });
  });

  it("is idempotent: syncing twice never duplicates", async () => {
    await exchangeService.connect(U, API_KEY, SECRET);
    await exchangeService.sync(U, now);
    const again = await exchangeService.sync(U, now + 60_000);
    expect(again).toMatchObject({ added: 0, updated: 2 });
    expect(db.trades).toHaveLength(2);
    expect(new Set(db.trades.map((t) => t.externalId)).size).toBe(2);
  });

  it("first sync reaches back a year, the next is incremental", async () => {
    await exchangeService.connect(U, API_KEY, SECRET);
    await exchangeService.sync(U, now);
    const first = bingx.calls.filter((c) => c.path === PATHS.swapFills).map((c) => Number(c.q.get("startTs")));
    expect(Math.min(...first)).toBe(now - 365 * 86_400_000);
    bingx.calls.length = 0;
    await exchangeService.sync(U, now + 6 * 3_600_000);
    const fills = bingx.calls.filter((c) => c.path === PATHS.swapFills).map((c) => Number(c.q.get("startTs")));
    expect(fills).toEqual([now - 86_400_000]);
    const pos = bingx.calls.filter((c) => c.path === PATHS.swapPositions).map((c) => Number(c.q.get("startTime")));
    expect(pos[0]).toBe(now - 90 * 86_400_000); // 90 days and 6 hours: two windows
  });

  it("keeps the member's edits through a re-sync and refreshes only exchange fields", async () => {
    await exchangeService.connect(U, API_KEY, SECRET);
    await exchangeService.sync(U, now);
    const t = db.trades[0]!;
    const edited = await journalService.updateTrade(U, t.id, { stop: 95_000, setup: "sfp", notes: "Swept the Asia low", mistakes: ["wrong size"], followedPlan: false, entry: 1, symbol: "HACK/USDT", riskPct: 0.5 });
    // 0.5 BTC x 1,000 / 10,000 = 5%, over the cap and flagged by the UI, not silently clipped.
    expect(edited).toMatchObject({ stop: 95_000, riskPct: 5, setup: "sfp", entry: 96_000, symbol: "BTC/USDT" });
    positions = [position("1700000000000000001", { netProfit: "740.9", avgClosePrice: "97499.5" }), positions[1]!];
    await exchangeService.sync(U, now + 60_000);
    expect(db.trades).toHaveLength(2);
    expect(db.trades[0]).toMatchObject({ stop: 95_000, riskPct: 5, setup: "sfp", notes: "Swept the Asia low", mistakes: ["wrong size"], followedPlan: false, exit: 97_499.5, pnl: 740.9 });
  });

  it("records a BingX failure on the connection without leaking the secret", async () => {
    await exchangeService.connect(U, API_KEY, SECRET);
    deps.client = () => createBingxClient({ apiKey: "k", secret: "s", gapMs: 0, fetch: (async () => new Response(JSON.stringify({ code: 100419, msg: "ip" }))) as unknown as typeof fetch });
    await expect(exchangeService.sync(U, now)).rejects.toBeInstanceOf(AppError);
    expect(db.conns[0]).toMatchObject({ status: "error", lastError: expect.stringMatching(/IP whitelist/) });
    expect(JSON.stringify(db.conns[0])).not.toContain(SECRET);
  });

  it("disconnect deletes the row", async () => {
    await exchangeService.connect(U, API_KEY, SECRET);
    await exchangeService.disconnect(U);
    expect(db.conns).toHaveLength(0);
    await expect(exchangeService.disconnect(U)).rejects.toThrow(/No BingX/);
  });
});

describe("risk on imported trades", () => {
  it("is unknown (null) until a stop is added, never zero", async () => {
    await exchangeService.connect(U, API_KEY, SECRET);
    await exchangeService.sync(U, now);
    const [a] = await journalService.listTrades(U);
    expect(a).toMatchObject({ stop: null, riskPct: null, source: "bingx" });
  });

  it("computes size x distance / equity, and is null without size or equity", () => {
    expect(importedRisk(0.5, 96_000, 95_800, 10_000)).toBe(1);
    expect(importedRisk(null, 96_000, 95_800, 10_000)).toBeNull();
    expect(importedRisk(0.5, 96_000, 95_800, null)).toBeNull();
  });

  it("rejects a stop on the wrong side of the entry", async () => {
    await exchangeService.connect(U, API_KEY, SECRET);
    await exchangeService.sync(U, now);
    const short = db.trades.find((t) => t.side === "sell")!;
    await expect(journalService.updateTrade(U, short.id, { stop: 97_000 })).rejects.toThrow(/Validation/);
    expect((await journalService.updateTrade(U, short.id, { stop: 98_500 })).riskPct).toBe(2.5);
  });
});

describe("exness report import", () => {
  const head = `<table><tr><th colspan="13"><b>Positions</b></th></tr><tr><td>Time</td><td>Position</td><td>Symbol</td><td>Type</td><td>Volume</td><td>Price</td><td>S / L</td><td>T / P</td><td>Time</td><td>Price</td><td>Commission</td><td>Swap</td><td>Profit</td></tr>`;
  const r = (id: string, sl: string, profit = "297.55") =>
    `<tr><td>2026.12.01 08:15:02</td><td>${id}</td><td>XAUUSDm</td><td>buy</td><td>0.30</td><td>4210.115</td><td>${sl}</td><td>0</td><td>2026.12.01 13:40:55</td><td>4239.870</td><td>-0.70</td><td>0</td><td>${profit}</td></tr>`;
  const file = (...rows: string[]) => Buffer.from(head + rows.join("") + "</table>");

  it("imports closed positions with the report's stop and flags risk over 2%", async () => {
    const res = await exchangeService.importExness(U, file(r("1", "4195.115"), r("2", "0")));
    expect(res).toEqual({ added: 2, updated: 0 });
    const [a, b] = await journalService.listTrades(U).then((ts) => ts.sort((x, y) => x.externalId!.localeCompare(y.externalId!)));
    expect(a).toMatchObject({ source: "exness", symbol: "XAUUSD", status: "closed", entry: 4210.115, stop: 4195.115, riskPct: 4.5 });
    expect(b).toMatchObject({ stop: null, riskPct: null });
  });

  it("re-uploading updates in place and keeps the member's notes", async () => {
    await exchangeService.importExness(U, file(r("1", "4195.115")));
    const [t] = await journalService.listTrades(U);
    await journalService.updateTrade(U, t!.id, { notes: "chased it" } as never);
    expect(await exchangeService.importExness(U, file(r("1", "4195.115", "300.00"), r("3", "0")))).toEqual({ added: 1, updated: 1 });
    const again = (await journalService.listTrades(U)).find((x) => x.externalId === "1")!;
    expect(again).toMatchObject({ notes: "chased it", pnl: 299.3 });
  });

  it("member adds a stop later: risk uses lots x contract size", async () => {
    await exchangeService.importExness(U, file(r("2", "0")));
    const [t] = await journalService.listTrades(U);
    expect((await journalService.updateTrade(U, t!.id, { stop: 4200.115 } as never)).riskPct).toBe(3);
  });

  it("explains a wrong file", async () => {
    await expect(exchangeService.importExness(U, Buffer.from("not a report"))).rejects.toThrow(/MT5 HTML report/);
  });
});
