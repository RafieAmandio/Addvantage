import express from "express";
// Express 4 drops async middleware rejections (requireAuth/requireAdmin/rate
// limiters all async-throw), which crashed the process as an unhandled
// rejection. This patches the router so they reach errorHandler instead.
import "express-async-errors";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { requestId } from "./core/middleware/request-id.middleware.js";
import { errorHandler } from "./core/middleware/error.middleware.js";
import { meetRedirect } from "./core/middleware/meet-redirect.middleware.js";
import { mountRoutes } from "./routes.js";
import { clearMemo } from "./core/utils/memo.js";

const MEMBER_WRITES = [
  "/auth",
  "/consult",
  "/journal",
  "/subscription/invoice",
  "/early-access",
  "/giveaway",
  "/black-friday/draft",
  "/batch/stream",
  "/timeline/pin",
];

const app = express();

app.use(helmet());
// maxAge: browsers cache the preflight for a day instead of ~5s, so client reads stop paying two round trips.
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true, maxAge: 86_400 }));
app.use(express.json({ limit: "1mb" }));
app.use(requestId);

// Any successful write (admin edit, ingest, profile change) drops the read cache,
// so cached reads never hide a change made through the API.
app.use((req, res, next) => {
  const write = req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS";
  // Member-only writes (logins, chat, journal, checkout, sign-ups) change nothing that is cached
  // for everyone, so they must not wipe the shared cache. Admin actions under those paths still do.
  const memberWrite = MEMBER_WRITES.some((p) => req.path.startsWith(p)) && !req.path.includes("/admin");
  if (write && !memberWrite) {
    res.on("finish", () => {
      if (res.statusCode < 400) clearMemo();
    });
  }
  next();
});

// Host-based shortlink redirects (meet.tradevantage.gg -> Zoom). Runs before
// the normal routes; non-matching hosts fall straight through.
app.use(meetRedirect);

mountRoutes(app);

app.use(errorHandler);

export { app };
