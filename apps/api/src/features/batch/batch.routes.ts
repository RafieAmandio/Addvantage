import { Router, type Request, type Response } from "express";
import { BatchApplicationSchema, BatchReviewSchema, BatchWaitlistSchema } from "@tradevantage/shared/schema";
import { ipRateLimit } from "@/core/middleware/rate-limit.middleware.js";
import { requireAuth } from "@/core/middleware/auth.middleware.js";
import { requireAdmin } from "@/core/middleware/admin.middleware.js";
import { validate } from "@/core/middleware/validate.middleware.js";
import { asyncHandler } from "@/core/utils/async-handler.js";
import { sendSuccess } from "@/core/utils/response.js";
import { batchService } from "./batch.service.js";

const router = Router();

// Public: same guards as the other intakes, IP rate limit plus the schema's honeypot.
router.post(
  "/",
  ipRateLimit({ limit: 10, windowSec: 300, action: "batch:submit" }),
  validate({ body: BatchApplicationSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchService.submit(req.body), "Application received", 201);
  }),
);

router.post(
  "/waitlist",
  ipRateLimit({ limit: 10, windowSec: 300, action: "batch:waitlist" }),
  validate({ body: BatchWaitlistSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchService.joinWaitlist(req.body), "On the list", 201);
  }),
);

const admin = [requireAuth, asyncHandler(requireAdmin)] as const;
router.get(
  "/admin/applications",
  ...admin,
  asyncHandler(async (_req: Request, res: Response) => {
    sendSuccess(res, await batchService.list(), "Applications");
  }),
);
router.post(
  "/admin/:id/review",
  ...admin,
  validate({ body: BatchReviewSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchService.review(req.params.id as string, req.body), "Application reviewed");
  }),
);

router.get(
  "/admin/waitlist",
  ...admin,
  asyncHandler(async (_req: Request, res: Response) => {
    sendSuccess(res, await batchService.waitlist(), "Waitlist");
  }),
);
router.post(
  "/admin/waitlist/notify",
  ...admin,
  asyncHandler(async (_req: Request, res: Response) => {
    sendSuccess(res, await batchService.notifyWaitlist(), "Waitlist emailed");
  }),
);

export { router as batchRoutes };
