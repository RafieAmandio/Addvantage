import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { BatchApplicationSchema, BatchBingxSchema, BatchReferralSchema, BatchReviewSchema, BatchStartSchema, BatchStepSchema, BatchWaitlistSchema, StreamLeadSchema, StreamSubmitSchema } from "@tradevantage/shared/schema";
import { ipRateLimit } from "@/core/middleware/rate-limit.middleware.js";
import { ValidationError } from "@/core/errors/index.js";
import type { MulterRequest } from "@/core/types/request.js";
import { upload } from "@/core/middleware/upload.middleware.js";
import { handleImageUpload } from "@/core/utils/upload-handler.js";
import { requireAuth } from "@/core/middleware/auth.middleware.js";
import { requireAdmin } from "@/core/middleware/admin.middleware.js";
import { validate } from "@/core/middleware/validate.middleware.js";
import { asyncHandler } from "@/core/utils/async-handler.js";
import { sendSuccess } from "@/core/utils/response.js";
import { batchSeatsService } from "./batch-seats.service.js";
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

// The private payment page. The token in the link is the key; it is only ever emailed.
const token = z.object({ token: z.string().uuid() });
router.get(
  "/pay/:token",
  validate({ params: token }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchSeatsService.payView(req.params.token as string), "Payment");
  }),
);
router.post(
  "/pay/:token/receipt",
  ipRateLimit({ limit: 20, windowSec: 300, action: "batch:receipt" }),
  validate({ params: token }),
  upload.single("image"),
  asyncHandler(async (req: Request, res: Response) => {
    const file = (req as MulterRequest).file;
    if (!file) throw new ValidationError(["No file provided"]);
    await batchSeatsService.addReceipt(req.params.token as string, file);
    sendSuccess(res, { ok: true }, "Receipt received", 201);
  }),
);
router.post(
  "/pay/:token/bingx",
  ipRateLimit({ limit: 20, windowSec: 300, action: "batch:bingx" }),
  validate({ params: token, body: BatchBingxSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    await batchSeatsService.addBingx(req.params.token as string, req.body.uid);
    sendSuccess(res, { ok: true }, "Saved");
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
const row = z.object({ id: z.string().uuid() });
router.get(
  "/admin/:id/receipt",
  ...admin,
  validate({ params: row }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchSeatsService.receiptUrl(req.params.id as string), "Receipt");
  }),
);
router.post(
  "/admin/:id/confirm-payment",
  ...admin,
  validate({ params: row, body: z.object({ method: z.enum(["usdt", "bca"]) }) }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchSeatsService.confirmPayment(req.params.id as string, req.body.method), "Payment confirmed");
  }),
);
router.post(
  "/admin/:id/reject-receipt",
  ...admin,
  validate({ params: row }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchSeatsService.rejectReceipt(req.params.id as string), "Receipt rejected");
  }),
);
router.post(
  "/admin/:id/bingx",
  ...admin,
  validate({ params: row, body: z.object({ done: z.boolean() }) }),
  asyncHandler(async (req: Request, res: Response) => {
    await batchSeatsService.markRace(req.params.id as string, req.body.done);
    sendSuccess(res, { ok: true }, "Saved");
  }),
);
router.get(
  "/admin/referrals",
  ...admin,
  asyncHandler(async (_req: Request, res: Response) => {
    sendSuccess(res, await batchSeatsService.referrals(), "Referral codes");
  }),
);
router.post(
  "/admin/referrals",
  ...admin,
  validate({ body: BatchReferralSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, await batchSeatsService.saveReferral(req.body), "Referral code saved");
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
