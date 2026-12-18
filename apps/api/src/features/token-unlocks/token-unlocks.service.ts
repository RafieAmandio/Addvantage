import { canOpenRoute } from "@tradevantage/shared";
import { ForbiddenError } from "@/core/errors/index.js";
import { memo } from "@/core/utils/memo.js";
import { tokenUnlocksRepository } from "./token-unlocks.repository.js";

// Display thresholds. The worker stores a wider band (>= 2% of circulating
// supply) so these can be tuned without a resync.
const MIN_PCT_SUPPLY = 4.9;
const HORIZON_DAYS = 90;

// Token unlocks are VIP-only, plus the Black Friday `crypto` tier. The gate lives here so unlock data never
// reaches free-tier clients (same pattern as the videos feature).
async function assertVipAccess(userId: string) {
  const profile = await tokenUnlocksRepository.getProfileAccess(userId);
  if (!profile || (!canOpenRoute(profile.tier, "/app/unlocks") && !profile.isAdmin)) {
    throw new ForbiddenError("VIP access required");
  }
}

export const tokenUnlocksService = {
  async getUpcoming(userId: string) {
    await assertVipAccess(userId);

    const now = new Date();
    const horizon = new Date(now.getTime() + HORIZON_DAYS * 86400 * 1000);
    const [rows, meta] = await Promise.all([
      memo("token-unlocks:upcoming", 60_000, () => tokenUnlocksRepository.listUpcoming()),
      memo("token-unlocks:meta", 60_000, () => tokenUnlocksRepository.getMeta()),
    ]);

    const events = rows
      // Rows may be up to a minute old, so drop unlocks that passed since the query.
      .filter((r) => r.unlockAt >= now && Number(r.pctSupply) > MIN_PCT_SUPPLY && r.unlockAt <= horizon)
      .map((r) => ({
        geckoId: r.geckoId,
        unlockAt: r.unlockAt.toISOString(),
        symbol: r.symbol,
        name: r.name,
        mcapRank: r.mcapRank,
        tokens: Number(r.tokens),
        pctSupply: Number(r.pctSupply),
        usdValue: Number(r.usdValue),
        price: Number(r.price),
        categories: r.categories,
        recipients: r.recipients,
      }));

    return {
      updatedAt: meta?.syncedAt?.toISOString() ?? null,
      trackedTop200: meta?.trackedTop200 ?? 0,
      horizonDays: HORIZON_DAYS,
      minPctSupply: MIN_PCT_SUPPLY,
      events,
    };
  },
};
