import { BATCH_OPENS_AT, batchIsOpen } from "@tradevantage/shared/schema";
import { env } from "@/config/env.js";
import { logger } from "@/config/logger.js";
import { listenBatchBot } from "@/integrations/telegram/batch-bot.js";
import { batchSeatsService } from "./batch-seats.service.js";
import { batchService } from "./batch.service.js";

const EVERY_MS = 60_000;
const OPEN_EMAIL_WINDOW_MS = 2 * 3600_000;

/** What is due at `now`. The open email goes out in the first two hours, reminders between 09:00 and 21:00 WIB. */
export function dueJobs(now: number) {
  const sinceOpen = now - Date.parse(BATCH_OPENS_AT);
  const hourWib = new Date(now + 7 * 3600_000).getUTCHours();
  return { openEmail: sinceOpen >= 0 && sinceOpen < OPEN_EMAIL_WINDOW_MS, reminders: sinceOpen >= 0 && hourWib >= 9 && hourWib < 21 };
}

/** One round. Payments are read before seats are released, and if the wallet can't be read nobody loses a seat that round. */
export async function runBatchJobs(now: number) {
  const due = dueJobs(now);
  const step = async (name: string, run: () => Promise<unknown>) => {
    try {
      await run();
      return true;
    } catch (err) {
      logger.error({ err: String(err) }, `batch: ${name} failed`);
      return false;
    }
  };
  // Every five minutes, so an address that keeps failing is not tried every minute.
  if (Math.floor(now / 60_000) % 5 === 0) {
    if (due.openEmail) await step("open email", () => batchService.notifyWaitlist());
    if (due.reminders) await step("reminders", () => batchService.remindUnfinished());
  }
  if (await step("usdt check", () => batchSeatsService.checkTransfers(now))) await step("release", () => batchSeatsService.releaseUnpaid(now));
  if (due.reminders) await step("pay reminders", () => batchSeatsService.remindToPay(now));
  await step("line", () => batchSeatsService.fillFromLine(now));
  await step("answers", () => batchSeatsService.answerDue(now));
  // Last, because it asks BingX about one person at a time.
  await step("bingx race", () => batchSeatsService.checkRace(now));
}

/** Emails and payment checks that run themselves. Production only, so a local server never writes to real people. */
export function startBatchJobs() {
  if (env.NODE_ENV !== "production") return;
  void listenBatchBot();
  let busy = false;
  setInterval(async () => {
    if (busy || !batchIsOpen()) return;
    busy = true;
    await runBatchJobs(Date.now()).finally(() => (busy = false));
  }, EVERY_MS).unref();
}
