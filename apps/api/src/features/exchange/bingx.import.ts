import { PATHS, type BingxClient } from "./bingx.client.js";

export const DAY = 86_400_000;
/** First sync reaches back this far. */
export const MAX_LOOKBACK = 365 * DAY;
/** positionHistory: startTime to endTime at most 90 days. */
const POSITION_SPAN = 90 * DAY;
/** allFillOrders: 30-day windows (CCXT's documented limit; the v3 docs give none). */
const FILL_SPAN = 30 * DAY;
/** spot historyOrders: no documented span, 30 days keeps each window well under its 10,000-order paging cap. */
const SPOT_SPAN = 30 * DAY;
const POSITION_PAGE = 1000;
const SPOT_PAGE = 100;

/** [from, to) split into consecutive windows of at most `span` ms. */
export function windows(from: number, to: number, span: number): [number, number][] {
  const out: [number, number][] = [];
  for (let a = from; a < to; a += span) out.push([a, Math.min(a + span, to)]);
  return out;
}

// ── Permissions ─────────────────────────────────────────────────────

const PERMISSION_NAME: Record<number, string> = { 1: "spot trading", 3: "futures trading", 4: "universal transfer", 5: "withdraw", 7: "internal transfer" };
const FLAG_NAME: Record<string, string> = {
  enableSpotAndMarginTrading: "spot trading",
  enableFutures: "futures trading",
  enableVanillaOptions: "options trading",
  enableWithdrawals: "withdraw",
  enableInternalTransfer: "internal transfer",
  permitsUniversalTransfer: "universal transfer",
};

/**
 * Read-only or nothing. The v3 docs return `permissions: number[]` (2 = read); an older shape returns
 * enable* flags. Anything else, or anything we cannot read, is rejected: we never store a key we could not check.
 */
export function checkPermissions(data: unknown): { ok: true } | { ok: false; message: string } {
  const d = (data ?? {}) as Record<string, unknown>;
  let extra: string[] | null = null;
  let canRead = true;
  if (Array.isArray(d.permissions)) {
    const ps = d.permissions.map(Number);
    canRead = ps.includes(2);
    extra = ps.filter((p) => p !== 2).map((p) => PERMISSION_NAME[p] ?? `permission ${p}`);
  } else if (Object.keys(FLAG_NAME).some((k) => k in d) || "enableReading" in d) {
    canRead = d.enableReading !== false;
    extra = Object.keys(FLAG_NAME).filter((k) => d[k] === true).map((k) => FLAG_NAME[k]!);
  }
  if (extra === null) return { ok: false, message: "BingX did not tell us what this key can do, so we did not save it. Try again, or make a new read-only key." };
  if (extra.length)
    return { ok: false, message: `This key has ${[...new Set(extra)].join(", ")} permission. Delete it on BingX and make a new key with Read only, no trading, no withdrawals.` };
  if (!canRead) return { ok: false, message: "This key has no read permission. Tick Read when you make the key." };
  return { ok: true };
}

// ── Fetch ───────────────────────────────────────────────────────────

export interface Position {
  positionId: string;
  symbol: string;
  positionSide: string;
  closeAllPositions?: boolean;
  positionAmt: string;
  closePositionAmt?: string;
  avgPrice: string;
  avgClosePrice: string | number;
  realizedProfit?: string;
  realisedProfit?: string;
  netProfit?: string;
  positionCommission?: string;
  totalFunding?: string;
  openTime: number;
  updateTime: number;
}

export interface SpotOrder {
  symbol: string;
  orderId: string | number;
  side: string;
  status: string;
  executedQty: string;
  cummulativeQuoteQty: string;
  avgPrice?: string;
  fee?: string | number;
  feeAsset?: string;
  time: number;
  updateTime?: number;
}

const list = <T>(d: unknown, ...keys: string[]): T[] => {
  if (Array.isArray(d)) return d as T[];
  for (const k of keys) {
    const v = (d as Record<string, unknown> | null)?.[k];
    if (Array.isArray(v)) return v as T[];
  }
  return [];
};

/** USDT-M symbols the member traded in [from, to), from their fills. positionHistory needs a symbol. */
export async function swapSymbols(c: BingxClient, from: number, to: number): Promise<string[]> {
  const syms = new Set<string>();
  for (const [a, b] of windows(from, to, FILL_SPAN)) {
    const fills = list<{ symbol?: string }>(await c.get(PATHS.swapFills, { currency: "USDT", tradingUnit: "COIN", startTs: a, endTs: b }), "fill_orders", "fillOrders");
    for (const f of fills) if (f.symbol) syms.add(f.symbol);
  }
  return [...syms].sort();
}

/** Closed USDT-M positions for one symbol in [from, to), every page of every 90-day window. */
export async function swapPositions(c: BingxClient, symbol: string, from: number, to: number): Promise<Position[]> {
  const out: Position[] = [];
  for (const [a, b] of windows(from, to, POSITION_SPAN)) {
    for (let page = 0; page < 50; page++) {
      const rows = list<Position>(await c.get(PATHS.swapPositions, { symbol, startTime: a, endTime: b, pageIndex: page, pageSize: POSITION_PAGE }), "positionHistory", "list");
      out.push(...rows);
      if (rows.length < POSITION_PAGE) break;
    }
  }
  return out;
}

/** Filled spot orders in [from, to), every page (BingX caps pageIndex x pageSize at 10,000). */
export async function spotOrders(c: BingxClient, from: number, to: number): Promise<SpotOrder[]> {
  const out: SpotOrder[] = [];
  for (const [a, b] of windows(from, to, SPOT_SPAN)) {
    for (let page = 1; page * SPOT_PAGE <= 10_000; page++) {
      const rows = list<SpotOrder>(await c.get(PATHS.spotOrders, { status: "FILLED", startTime: a, endTime: b, pageIndex: page, pageSize: SPOT_PAGE }), "orders");
      out.push(...rows);
      if (rows.length < SPOT_PAGE) break;
    }
  }
  return out;
}

// ── Map to journal rows ─────────────────────────────────────────────

/** The exchange-owned fields of an imported trade. A re-sync only ever writes these. */
export interface Imported {
  externalId: string;
  symbol: string;
  side: "buy" | "sell";
  entry: number;
  exit: number;
  size: number;
  pnl: number;
  fees: number;
  openedAt: Date;
  closedAt: Date;
}

const n = (v: unknown) => (v === undefined || v === null || v === "" ? 0 : Number(v));
const pair = (s: string) => s.replace("-", "/");

export function fromPosition(p: Position): Imported | null {
  if (p.closeAllPositions === false) return null;
  const amt = n(p.positionAmt);
  const side = p.positionSide === "SHORT" || (p.positionSide === "BOTH" && amt < 0) ? "sell" : "buy";
  const entry = n(p.avgPrice);
  const exit = n(p.avgClosePrice);
  if (!(entry > 0) || !(exit > 0)) return null;
  const commission = n(p.positionCommission);
  const funding = n(p.totalFunding);
  return {
    externalId: String(p.positionId),
    symbol: pair(p.symbol),
    side,
    entry,
    exit,
    size: Math.abs(n(p.closePositionAmt) || amt),
    pnl: p.netProfit !== undefined ? n(p.netProfit) : n(p.realizedProfit ?? p.realisedProfit) + commission + funding,
    // Commission comes back negative when paid; funding is signed from the member's side.
    fees: -(commission + funding),
    openedAt: new Date(Number(p.openTime)),
    closedAt: new Date(Number(p.updateTime)),
  };
}

/**
 * Spot has no positions, so filled orders become round trips: a trip opens on the first buy from flat and closes
 * when sells bring the holding back to flat. Sells with nothing bought in the window are skipped (bought earlier).
 * Holdings still open are not imported until they close.
 */
export function spotRoundTrips(orders: SpotOrder[]): Imported[] {
  const out: Imported[] = [];
  const open = new Map<string, { id: string; at: number; held: number; bought: number; cost: number; sold: number; got: number; fees: number }>();
  const sorted = [...orders].filter((o) => o.status === "FILLED" && n(o.executedQty) > 0).sort((a, b) => (a.updateTime ?? a.time) - (b.updateTime ?? b.time));
  for (const o of sorted) {
    const qty = n(o.executedQty);
    const quote = n(o.cummulativeQuoteQty);
    const price = n(o.avgPrice) || quote / qty;
    const base = o.symbol.split("-")[0];
    const feeBase = o.feeAsset === base;
    const fee = Math.abs(n(o.fee)) * (feeBase ? price : 1);
    let t = open.get(o.symbol);
    if (o.side === "BUY") {
      if (!t) open.set(o.symbol, (t = { id: String(o.orderId), at: o.time, held: 0, bought: 0, cost: 0, sold: 0, got: 0, fees: 0 }));
      // A fee taken in the coin comes out of the holding.
      t.held += qty - (feeBase ? Math.abs(n(o.fee)) : 0);
      t.bought += qty;
      t.cost += quote;
      t.fees += fee;
    } else if (o.side === "SELL" && t) {
      t.held -= qty;
      t.sold += qty;
      t.got += quote;
      t.fees += fee;
      // Flat, allowing for dust left by rounding.
      if (t.held <= t.bought * 1e-3) {
        out.push({
          externalId: `spot:${t.id}`,
          symbol: pair(o.symbol),
          side: "buy",
          entry: t.cost / t.bought,
          exit: t.got / t.sold,
          size: t.bought,
          pnl: t.got - t.cost * (t.sold / t.bought) - t.fees,
          fees: t.fees,
          openedAt: new Date(t.at),
          closedAt: new Date(o.updateTime ?? o.time),
        });
        open.delete(o.symbol);
      }
    }
  }
  return out;
}

/** Everything closed in the window: USDT-M perps first, then spot. One row per id, even if two windows share an edge. */
export async function fetchClosedTrades(c: BingxClient, w: { fillsFrom: number; positionsFrom: number; spotFrom: number; to: number }): Promise<Imported[]> {
  const out = new Map<string, Imported>();
  for (const sym of await swapSymbols(c, w.fillsFrom, w.to)) for (const p of await swapPositions(c, sym, w.positionsFrom, w.to)) {
    const t = fromPosition(p);
    if (t) out.set(t.externalId, t);
  }
  for (const t of spotRoundTrips(await spotOrders(c, w.spotFrom, w.to))) out.set(t.externalId, t);
  return [...out.values()];
}
