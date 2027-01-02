import { Router, type Request, type Response } from "express";
import { BatchApplicationSchema, BatchReviewSchema, BatchStartSchema, BatchStepSchema, BatchWaitlistSchema, StreamLeadSchema, StreamSubmitSchema } from "@tradevantage/shared/schema";
import { upload } from "@/core/middleware/upload.middleware.js";
import { handleImageUpload } from "@/core/utils/upload-handler.js";
import { requireAuth } from "@/core/middleware/auth.middleware.js";
import { requireAdmin } from "@/core/middleware/admin.middleware.js";
import { validate } from "@/core/middleware/validate.middleware.js";
import { asyncHandler } from "@/core/utils/async-handler.js";
import { sendSuccess } from "@/core/utils/response.js";
import { batchService } from "./batch.service.js";

const router = Router();

// Public, no IP rate limit: the web app calls these from its server actions, so every applicant
// shares one IP and a per-IP cap blocks everyone at once. The schema's honeypot still applies.
router.post(
  "/",
  validate({ body: BatchApplicationSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchService.submit(req.body), "Application received", 201);
  }),
);

router.post(
  "/start",
  validate({ body: BatchStartSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchService.start(req.body), "Saved");
  }),
);
router.post(
  "/step",
  validate({ body: BatchStepSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchService.saveStep(req.body), "Saved");
  }),
);

router.post(
  "/waitlist",
  validate({ body: BatchWaitlistSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchService.joinWaitlist(req.body), "On the list", 201);
  }),
);

// Stream form (tradevantage.gg/free-weekend).
router.post(
  "/stream/lead",
  validate({ body: StreamLeadSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchService.streamLead(req.body), "Saved");
  }),
);
// Follow screenshots are not sensitive, so they go to the default public bucket.
router.post(
  "/stream/upload",
  upload.single("image"),
  asyncHandler(handleImageUpload("stream-follow")),
);
router.post(
  "/stream/submit",
  validate({ body: StreamSubmitSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchService.streamSubmit(req.body), "Application received", 201);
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

router.post(
  "/admin/stream/notify",
  ...admin,
  asyncHandler(async (_req: Request, res: Response) => {
    sendSuccess(res, await batchService.notifyStream(), "Stream results sent");
  }),
);

export { router as batchRoutes };
