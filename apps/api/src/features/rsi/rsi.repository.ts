import { memo } from "@/core/utils/memo.js";
import { prisma } from "@/config/database.js";

const SELECT = {
  symbol: true,
  interval: true,
  rsi: true,
  price: true,
  ts: true,
  fetchedAt: true,
} as const;

export const rsiRepository = {
  listByInterval: (interval: string) =>
    memo(`rsi:i:${interval}`, 60_000, () => prisma.rsiSnapshot.findMany({
      where: { interval },
      select: SELECT,
      orderBy: { symbol: "asc" },
    })),

  listAll: () =>
    memo("rsi:all", 60_000, () => prisma.rsiSnapshot.findMany({
      select: SELECT,
      orderBy: [{ symbol: "asc" }, { interval: "asc" }],
    })),

  listBySymbol: (symbol: string) =>
    memo(`rsi:s:${symbol}`, 60_000, () => prisma.rsiSnapshot.findMany({
      where: { symbol },
      select: SELECT,
      orderBy: { interval: "asc" },
    })),
};
