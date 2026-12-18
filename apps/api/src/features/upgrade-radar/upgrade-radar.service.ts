import { canOpenRoute } from "@tradevantage/shared";
import { ForbiddenError } from "@/core/errors/index.js";
import { memo } from "@/core/utils/memo.js";
import { upgradeRadarRepository } from "./upgrade-radar.repository.js";

const HORIZON_DAYS = 90;

// Upgrade Radar is VIP-only, plus the Black Friday `crypto` tier. The gate lives here so catalyst data never
// reaches free-tier clients (same pattern as the token-unlocks feature).
async function assertVipAccess(userId: string) {
  const profile = await upgradeRadarRepository.getProfileAccess(userId);
  if (!profile || (!canOpenRoute(profile.tier, "/app/upgrades") && !profile.isAdmin)) {
    throw new ForbiddenError("VIP access required");
  }
}

export const upgradeRadarService = {
  async getUpcoming(userId: string) {
    await assertVipAccess(userId);

    const now = Date.now();
    const horizon = new Date(now + HORIZON_DAYS * 86400 * 1000);
    const since = new Date(now - 86400 * 1000);
    const [rows, meta] = await Promise.all([
      memo("upgrade-radar:upcoming", 60_000, () => upgradeRadarRepository.listUpcoming()),
      memo("upgrade-radar:meta", 60_000, () => upgradeRadarRepository.getMeta()),
    ]);

    const events = rows
      // Rows may be up to a minute old; keep the repository's 1-day lookback exact.
      .filter((r) => r.dateStart >= since && r.dateStart <= horizon)
      .map((r) => ({
        id: r.eventId.toString(),
        geckoId: r.coinGeckoId,
        symbol: r.symbol,
        name: r.name,
        mcapRank: r.mcapRank,
        title: r.title,
        category: r.category,
        cmcCategory: r.cmcCategory,
        impact: r.impact,
        impactScore: r.impactScore !== null ? Number(r.impactScore) : null,
        dateStart: r.dateStart.toISOString(),
        dateApprox: r.dateApprox,
        displayDate: r.displayDate,
        source: r.source,
        coinIcon: r.coinIcon,
      }));

    return {
      updatedAt: meta?.syncedAt?.toISOString() ?? null,
      trackedTop200: meta?.trackedTop200 ?? 0,
      horizonDays: HORIZON_DAYS,
      events,
    };
  },
};
