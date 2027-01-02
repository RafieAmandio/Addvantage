import type { Prisma } from "@tradevantage/db";
import { NotFoundError, ValidationError } from "@/core/errors/index.js";
import { journalRepository as repo } from "./journal.repository.js";
import { exnessRiskPct } from "../exchange/exness.import.js";

type Row = NonNullable<Awaited<ReturnType<typeof repo.findTrade>>>;
const num = (d: Prisma.Decimal | null) => (d === null ? null : Number(d.toString()));

/** Decimals go out as numbers so the web can do maths on them. No rounding. */
function toTrade(r: Row) {
  return {
    id: r.id,
    symbol: r.symbol,
    side: r.side,
    setup: r.setup,
    timeframe: r.timeframe,
    status: r.status,
    entry: num(r.entry)!,
    stop: num(r.stop),
    target: num(r.target),
    exit: num(r.exit),
    size: num(r.size),
    riskPct: num(r.riskPct),
    source: r.source,
    externalId: r.externalId,
    pnl: num(r.pnl),
    fees: num(r.fees),
    openedAt: r.openedAt.toISOString(),
    closedAt: r.closedAt?.toISOString() ?? null,
    followedPlan: r.followedPlan,
    mistakes: r.mistakes,
    notes: r.notes,
    screenshotUrl: r.screenshotUrl,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

type TradeBody = Record<string, unknown> & { openedAt?: string; closedAt?: string | null };
const dates = (b: TradeBody) => ({
  ...b,
  ...(b.openedAt !== undefined ? { openedAt: new Date(b.openedAt) } : {}),
  ...(b.closedAt !== undefined ? { closedAt: b.closedAt === null ? null : new Date(b.closedAt) } : {}),
});
const day = (date: string) => new Date(`${date}T00:00:00.000Z`);

/** On an imported trade the member owns these; the exchange owns the rest and a re-sync refreshes only that. */
const MEMBER_FIELDS = ["setup", "timeframe", "stop", "target", "followedPlan", "mistakes", "notes", "screenshotUrl"] as const;

/**
 * Risk of an imported trade once the member adds a stop: size x |entry - stop| / equity, in %.
 * The same sum as the journal's position size, run backwards. Null when the size or equity is unknown.
 */
export function importedRisk(size: number | null, entry: number, stop: number, equity: number | null): number | null {
  if (!size || !equity || !(equity > 0)) return null;
  return Number(((size * Math.abs(entry - stop)) / equity * 100).toFixed(4));
}

async function updateImported(r: Row, userId: string, body: TradeBody) {
  const data: Record<string, unknown> = {};
  for (const k of MEMBER_FIELDS) if (body[k] !== undefined) data[k] = body[k];
  if (typeof data.stop === "number") {
    const entry = num(r.entry)!;
    const stop = data.stop;
    if (r.side === "buy" ? stop >= entry : stop <= entry) throw new ValidationError([`body.stop: a ${r.side} needs the stop ${r.side === "buy" ? "under" : "over"} the entry ${entry}`]);
    const s = await repo.getSettings(userId);
    const equity = s ? num(s.equity) : 10000;
    // Exness sizes are lots, BingX sizes are coins.
    data.riskPct = r.source === "exness" ? exnessRiskPct(r.symbol, num(r.size) ?? 0, entry, stop, equity) : importedRisk(num(r.size), entry, stop, equity);
  }
  return toTrade(await repo.updateTrade(r.id, data as Prisma.JournalTradeUpdateInput));
}

export const journalService = {
  listTrades: async (userId: string) => (await repo.listTrades(userId)).map(toTrade),

  createTrade: async (userId: string, body: TradeBody) =>
    toTrade(await repo.createTrade(userId, dates(body) as Omit<Prisma.JournalTradeUncheckedCreateInput, "userId">)),

  updateTrade: async (userId: string, id: string, body: TradeBody) => {
    const r = await repo.findTrade(id, userId);
    if (!r) throw new NotFoundError("Trade not found");
    if (r.source !== "manual") return updateImported(r, userId, body);
    return toTrade(await repo.updateTrade(id, dates(body) as Prisma.JournalTradeUpdateInput));
  },

  deleteTrade: async (userId: string, id: string) => {
    const { count } = await repo.deleteTrade(id, userId);
    if (!count) throw new NotFoundError("Trade not found");
  },

  getSettings: async (userId: string) => {
    const s = await repo.getSettings(userId);
    return s ? { equity: num(s.equity)!, currency: s.currency, riskTier: num(s.riskTier)! } : { equity: 10000, currency: "USD", riskTier: 1.5 };
  },

  saveSettings: async (userId: string, body: { equity: number; currency: string; riskTier: number }) => {
    const s = await repo.upsertSettings(userId, body);
    return { equity: num(s.equity)!, currency: s.currency, riskTier: num(s.riskTier)! };
  },

  getPlan: async (userId: string, date: string) => {
    const p = await repo.getPlan(userId, day(date));
    return p ? { date, picks: p.picks, updatedAt: p.updatedAt.toISOString() } : null;
  },

  savePlan: async (userId: string, date: string, picks: Prisma.InputJsonValue) => {
    const p = await repo.upsertPlan(userId, day(date), picks);
    return { date, picks: p.picks, updatedAt: p.updatedAt.toISOString() };
  },
};
