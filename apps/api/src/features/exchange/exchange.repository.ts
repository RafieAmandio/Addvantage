import { prisma } from "@/config/database.js";
import type { Prisma } from "@tradevantage/db";

export const exchangeRepository = {
  list: (userId: string) => prisma.exchangeConnection.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
  find: (userId: string, exchange: string) => prisma.exchangeConnection.findUnique({ where: { userId_exchange: { userId, exchange } } }),
  upsert: (userId: string, exchange: string, data: Omit<Prisma.ExchangeConnectionUncheckedCreateInput, "userId" | "exchange">) =>
    prisma.exchangeConnection.upsert({ where: { userId_exchange: { userId, exchange } }, create: { ...data, userId, exchange }, update: data }),
  update: (id: string, data: Prisma.ExchangeConnectionUpdateInput) => prisma.exchangeConnection.update({ where: { id }, data }),
  remove: (userId: string, exchange: string) => prisma.exchangeConnection.deleteMany({ where: { userId, exchange } }),
  /** Connections not synced since `before` (or never). */
  due: (exchange: string, before: Date) =>
    prisma.exchangeConnection.findMany({ where: { exchange, OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: before } }] }, select: { userId: true } }),

  knownIds: async (userId: string, source: string, ids: string[]) =>
    new Set((await prisma.journalTrade.findMany({ where: { userId, source, externalId: { in: ids } }, select: { externalId: true } })).map((r) => r.externalId)),

  /** Insert new imports; on a known (user, source, external id) refresh only the exchange-owned fields. */
  upsertTrade: (userId: string, source: string, t: Omit<Prisma.JournalTradeUncheckedCreateInput, "userId" | "source"> & { externalId: string }) => {
    const owned = { symbol: t.symbol, side: t.side, status: t.status, entry: t.entry, exit: t.exit, size: t.size, pnl: t.pnl, fees: t.fees, openedAt: t.openedAt, closedAt: t.closedAt };
    return prisma.journalTrade.upsert({
      where: { userId_source_externalId: { userId, source, externalId: t.externalId } },
      create: { ...t, userId, source },
      update: owned,
    });
  },
};
