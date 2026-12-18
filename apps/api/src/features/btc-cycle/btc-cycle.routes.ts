import { memo } from "@/core/utils/memo.js";
import { Router } from "express";
import type { Request, Response } from "express";
import { optionalAuth } from "@/core/middleware/auth.middleware.js";
import { tierRateLimit } from "@/core/middleware/rate-limit.middleware.js";
import type { AuthUser } from "@/core/types/request.js";
import { asyncHandler } from "@/core/utils/async-handler.js";
import { sendSuccess } from "@/core/utils/response.js";
import { prisma } from "@/config/database.js";

const router = Router();

const getTier = (req: Request) => {
  const user = (req as Request & { user?: AuthUser & { tier?: string } }).user;
  return user?.tier === "vip" ? ("vip" as const) : ("free" as const);
};

router.get(
  "/",
  optionalAuth,
  tierRateLimit("api:btc-cycle", getTier),
  asyncHandler(async (_req, res: Response) => {
    const row = await memo("btc-cycle:latest", 60_000, () =>
      prisma.btcCycleSnapshot.findUnique({ where: { id: 1 }, select: { data: true, syncedAt: true } }),
    );
    res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=1800");
    sendSuccess(res, row ? { ...(row.data as object), syncedAt: row.syncedAt } : null);
  }),
);

export { router as btcCycleRoutes };
