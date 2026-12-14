import { prisma, Prisma } from "@tradevantage/db";
import { logger } from "../lib/logger";
import { fetchAll } from "./sources";
import { buildSnapshot, type Store } from "./build";

/** Rebuild the Bitcoin cycle snapshot. Keeps the carried daily store (skew, funding, OI) from the last good row. */
export async function syncBtcCycle(): Promise<void> {
  const prev = await prisma.btcCycleSnapshot.findUnique({ where: { id: 1 }, select: { store: true } });
  const fetched = await fetchAll();
  const { snapshot, store } = buildSnapshot(fetched, (prev?.store ?? undefined) as Partial<Store> | undefined);
  const row = {
    dataDay: snapshot.dataDay,
    data: snapshot as unknown as Prisma.InputJsonValue,
    store: store as unknown as Prisma.InputJsonValue,
    syncedAt: new Date(),
  };
  await prisma.btcCycleSnapshot.upsert({ where: { id: 1 }, create: { id: 1, ...row }, update: row });
  logger.info({ dataDay: snapshot.dataDay, posture: snapshot.posture.word, cwRisk: snapshot.cwRisk.score, errors: snapshot.errors }, "btc-cycle: synced");
}
