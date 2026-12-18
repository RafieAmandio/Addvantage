import { memo } from "@/core/utils/memo.js";
import { prisma } from "@/config/database.js";

const SNAPSHOT_SELECT = {
  symbol: true,
  fridayClose: true,
  mondayOpen: true,
  currentPrice: true,
  gapPct: true,
  gapDirection: true,
  fillPct: true,
  status: true,
  weekStart: true,
  ts: true,
  fetchedAt: true,
} as const;

export const gapScreenerRepository = {
  listActive: () =>
    memo("gap:active", 60_000, () => prisma.gapSnapshot.findMany({
      where: { status: { not: "expired" } },
      select: SNAPSHOT_SELECT,
      orderBy: { gapPct: "desc" },
    })),

  listAll: () =>
    memo("gap:all", 60_000, () => prisma.gapSnapshot.findMany({
      select: SNAPSHOT_SELECT,
      orderBy: { gapPct: "desc" },
    })),
};
