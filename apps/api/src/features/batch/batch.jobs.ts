import { BATCH_OPENS_AT } from "@tradevantage/shared/schema";
import { env } from "@/config/env.js";
import { logger } from "@/config/logger.js";
import { batchService } from "./batch.service.js";

const EVERY_MS = 5 * 60_000;
const OPEN_EMAIL_WINDOW_MS = 2 * 3600_000;

/** What is due at `now`. The open email goes out in the first two hours, reminders between 09:00 and 21:00 WIB. */
export function dueJobs(now: number) {
  const sinceOpen = now - Date.parse(BATCH_OPENS_AT);
  const hourWib = new Date(now + 7 * 3600_000).getUTCHours();
  return { openEmail: sinceOpen >= 0 && sinceOpen < OPEN_EMAIL_WINDOW_MS, reminders: sinceOpen >= 0 && hourWib >= 9 && hourWib < 21 };
}

/** Emails that send themselves. Production only, so a local server never writes to real people. */
export function startBatchJobs() {
  if (env.NODE_ENV !== "production") return;
  setInterval(async () => {
    try {
      const due = dueJobs(Date.now());
      if (due.openEmail) await batchService.notifyWaitlist();
      if (due.reminders) await batchService.remindUnfinished();
    } catch (err) {
      logger.error({ err: String(err) }, "batch: job failed");
    }
  }, EVERY_MS).unref();
}
