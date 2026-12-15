import { prisma } from "@tradevantage/db";

export const predictionRepository = {
  async listTrackedWithLatestSnapshot() {
    // Nested `include: { snapshots: { take: 1 } }` made Prisma pull every snapshot row (~9 MB of JSON)
    // and trim in memory, which took 20s+ through the pooler. One indexed lookup per market instead.
    const tracked = await prisma.polymarketTracked.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
    return Promise.all(
      tracked.map(async (t) => {
        const latest = await prisma.polymarketSnapshot.findFirst({ where: { trackedId: t.id }, orderBy: { fetchedAt: "desc" } });
        return { ...t, snapshots: latest ? [latest] : [] };
      }),
    );
  },

  async listWeekSnapshots(trackedIds: string[]) {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    return prisma.polymarketSnapshot.findMany({
      where: {
        trackedId: { in: trackedIds },
        fetchedAt: { gte: sevenDaysAgo },
      },
      orderBy: { fetchedAt: "asc" },
      select: { trackedId: true, outcomes: true },
    });
  },
};
