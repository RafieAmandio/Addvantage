import { timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { z } from "zod";
import { env } from "@/config/env.js";
import { logger } from "@/config/logger.js";
import { requireAuth } from "@/core/middleware/auth.middleware.js";
import { ipRateLimit, userRateLimit } from "@/core/middleware/rate-limit.middleware.js";
import { validate } from "@/core/middleware/validate.middleware.js";
import { UnauthorizedError, ValidationError } from "@/core/errors/index.js";
import { asyncHandler } from "@/core/utils/async-handler.js";
import { sendSuccess } from "@/core/utils/response.js";
import type { AuthRequest } from "@/core/types/request.js";
import { exchangeService } from "./exchange.service.js";

// BingX keys and secrets are long alphanumeric strings. The regex also keeps them safe in a header.
const credential = z.string().trim().min(16).max(256).regex(/^[A-Za-z0-9]+$/, "letters and digits only");
export const connectSchema = z.object({ apiKey: credential, apiSecret: credential });

/** Static bearer for the worker's 6-hourly call. Unset token = endpoint disabled. */
function syncToken(req: Request, _res: Response, next: NextFunction) {
  const token = env.EXCHANGE_SYNC_TOKEN;
  const got = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  if (!token || got.length !== token.length || !timingSafeEqual(Buffer.from(got), Buffer.from(token))) throw new UnauthorizedError("Invalid sync token");
  next();
}

const uid = (req: unknown) => (req as AuthRequest).user.id;
const router = Router();

router.get("/", requireAuth, userRateLimit({ limit: 60, action: "exchange:read" }), asyncHandler(async (req, res) => sendSuccess(res, await exchangeService.list(uid(req)))));

// Connecting calls BingX with the pasted key: limited per member and per IP so this is no key-testing oracle.
router.post(
  "/bingx",
  requireAuth,
  ipRateLimit({ limit: 10, windowSec: 600, action: "exchange:connect" }),
  userRateLimit({ limit: 5, windowSec: 600, action: "exchange:connect" }),
  validate({ body: connectSchema }),
  asyncHandler(async (req, res) => sendSuccess(res, await exchangeService.connect(uid(req), req.body.apiKey, req.body.apiSecret), "BingX connected", 201)),
);

router.post("/bingx/sync", requireAuth, userRateLimit({ limit: 6, windowSec: 600, action: "exchange:sync" }), asyncHandler(async (req, res) => sendSuccess(res, await exchangeService.sync(uid(req)), "Synced")));

router.delete(
  "/bingx",
  requireAuth,
  userRateLimit({ limit: 20, action: "exchange:write" }),
  asyncHandler(async (req, res) => {
    await exchangeService.disconnect(uid(req));
    sendSuccess(res, null, "BingX disconnected");
  }),
);

// Exness has no history API: the member uploads the MT5 history report (HTML, a few MB at most).
const report = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
router.post(
  "/exness/import",
  requireAuth,
  userRateLimit({ limit: 10, windowSec: 600, action: "exchange:import" }),
  report.single("report"),
  asyncHandler(async (req, res) => {
    const file = (req as Request & { file?: { buffer: Buffer } }).file;
    if (!file) throw new ValidationError(["report: attach the MT5 history report (.html)"]);
    sendSuccess(res, await exchangeService.importExness(uid(req), file.buffer), "Exness report imported");
  }),
);

// Answers at once; the syncs run after, one connection at a time.
router.post("/internal/sync-due", syncToken, (_req, res) => {
  exchangeService.syncDue().catch((err) => logger.error({ err: String(err) }, "exchange sync-due failed"));
  sendSuccess(res, null, "Sync started", 202);
});

export { router as exchangeRoutes };
