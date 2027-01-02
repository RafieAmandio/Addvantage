import { prisma } from "@/config/database.js";
import { logger } from "@/config/logger.js";
import { answerTime, batchSeatsService } from "./batch-seats.service.js";
import { AppError } from "@/core/errors/index.js";
import { batchWaitlistJoinedEmail, batchWaitlistOpenEmail, getEmailProvider, batchReceivedEmail, batchUnfinishedEmail, streamAcceptedEmail } from "@/integrations/email/index.js";
import { batchBotUrl } from "@/integrations/telegram/batch-bot.js";
import { notifyBatchApplicationWhatsApp } from "@/integrations/whatsapp/notify.js";
import { BATCH_CURRENT, BATCH_STARTS, STREAM_BATCH, batchIsOpen, type BatchApplicationInput, type BatchWaitlistInput, type BatchReviewInput, type BatchStartInput, type BatchStepInput, type StreamLeadInput, type StreamSubmitInput } from "@tradevantage/shared/schema";

const assertOpen = () => {
  if (!batchIsOpen()) throw new AppError(`Applications open ${BATCH_STARTS}, 00:00 WIB.`, 403);
};
type Saved = { remindedAt?: string };
const REMIND_AFTER_MS = 3 * 3600_000;

export const batchService = {
  // Step 1: the email alone, saved at once so nobody who starts is lost.
  async start({ email }: BatchStartInput) {
    assertOpen();
    const row = await prisma.batchApplication.upsert({
      where: { batch_email: { batch: BATCH_CURRENT, email } },
      update: {},
      create: { batch: BATCH_CURRENT, email, name: "", contact: "", answers: {}, status: "started" },
      select: { id: true, status: true },
    });
    return { id: row.id, done: row.status !== "started" };
  },

  // Steps 2 and 3. The id from step 1 plus the matching email identifies the row.
  async saveStep({ id, email, you, trading }: BatchStepInput) {
    const row = await prisma.batchApplication.findUnique({ where: { id }, select: { email: true, batch: true, status: true, answers: true } });
    if (!row || row.batch !== BATCH_CURRENT || row.email !== email) throw new AppError("Start again from your email.", 404);
    if (row.status !== "started") throw new AppError("This application is already in.", 409);
    await prisma.batchApplication.update({ where: { id }, data: { ...you, answers: { ...(row.answers as object), ...trading } } });
    return { id };
  },

  // One reminder, three hours after they stopped. Writing the mark first, only if the row has not moved,
  // means two servers never send twice and a step saved meanwhile is never lost.
  async remindUnfinished() {
    const provider = getEmailProvider();
    if (!batchIsOpen() || !provider) return { sent: 0 };
    const rows = await prisma.batchApplication.findMany({
      where: { batch: BATCH_CURRENT, status: "started", updatedAt: { lt: new Date(Date.now() - REMIND_AFTER_MS) } },
      select: { id: true, name: true, email: true, answers: true, updatedAt: true },
    });
    let sent = 0;
    for (const r of rows) {
      const answers = r.answers as Saved;
      if (answers.remindedAt) continue;
      const { count } = await prisma.batchApplication.updateMany({
        where: { id: r.id, status: "started", updatedAt: r.updatedAt },
        data: { answers: { ...answers, remindedAt: new Date().toISOString() } },
      });
      if (!count) continue;
      const m = batchUnfinishedEmail(r.name);
      try {
        await provider.sendHtml({ to: { email: r.email }, subject: m.subject, html: m.html });
        sent++;
      } catch (err) {
        logger.error({ err: String(err), id: r.id }, "batch: reminder failed");
        // Unmarked again, so it is retried after another three hours.
        await prisma.batchApplication.updateMany({ where: { id: r.id, status: "started" }, data: { answers } });
      }
    }
    if (sent) logger.info({ sent }, "batch: reminders sent");
    return { sent };
  },

  // One application per email per batch. Resubmitting before review replaces it; after review it's locked.
  async submit(input: BatchApplicationInput) {
    assertOpen();
    const key = { batch_email: { batch: BATCH_CURRENT, email: input.email } };
    const existing = await prisma.batchApplication.findUnique({ where: key, select: { status: true, answers: true } });
    const started = existing?.status === "started";
    if (existing && !started && existing.status !== "submitted") {
      throw new AppError("This application has already been reviewed. We'll be in touch.", 409);
    }
    const referral = await batchSeatsService.checkReferral(input.referral);
    // The reminder mark is kept, so the desk can see who came back because of it.
    const remindedAt = (existing?.answers as Saved | undefined)?.remindedAt;
    const data = { name: input.name, contact: input.contact, answers: { ...input.answers, ...(remindedAt && { remindedAt }) }, status: "submitted", referralCode: referral.code, referralPercent: referral.percent };
    const isNew = !existing || started;
    const decideAt = isNew ? answerTime() : undefined;
    const row = await prisma.batchApplication.upsert({
      where: key,
      update: { ...data, decideAt },
      create: { batch: BATCH_CURRENT, email: input.email, ...data, decideAt },
    });
    if (isNew) {
      const m = batchReceivedEmail(input.name, batchBotUrl());
      getEmailProvider()
        ?.sendHtml({ to: { email: input.email }, subject: m.subject, html: m.html })
        .catch((err) => logger.error({ err: String(err) }, "batch: received email failed"));
      notifyBatchApplicationWhatsApp({ batch: BATCH_CURRENT, name: input.name, contact: input.contact, experience: input.answers.experience, referral: referral.code ?? undefined, answer: input.answers.goal, decideAt: row.decideAt }).catch(() => {});
    }
    logger.info({ id: row.id, batch: BATCH_CURRENT }, "batch: application submitted");
    return { id: row.id, decideAt: row.decideAt, telegram: batchBotUrl() };
  },

  list: () => prisma.batchApplication.findMany({ orderBy: { createdAt: "desc" } }),

  async review(id: string, input: BatchReviewInput) {
    const row = await prisma.batchApplication.findUnique({ where: { id }, select: { batch: true, status: true } });
    if (!row) throw new AppError("Application not found", 404);
    if (row.status === "paid") throw new AppError("This seat is paid. Refund them before changing it.", 409);
    // For the current batch, accepting means holding a seat and sending the payment link.
    if (row.batch === BATCH_CURRENT && input.status === "accepted") await batchSeatsService.acceptByDesk(id);
    return prisma.batchApplication.update({
      where: { id },
      data: { status: input.status, ...(input.status !== "accepted" && { seatNo: null }), reviewNote: input.note ?? null, reviewedAt: new Date() },
    });
  },

  // Before applications open. Joining twice is a no-op, so only the first join gets the confirmation.
  async joinWaitlist({ email }: BatchWaitlistInput) {
    const key = { batch_email: { batch: BATCH_CURRENT, email } };
    if (await prisma.batchWaitlist.findUnique({ where: key, select: { id: true } })) return { joined: true };
    await prisma.batchWaitlist.create({ data: { batch: BATCH_CURRENT, email } });
    const provider = getEmailProvider();
    if (provider) {
      const m = batchWaitlistJoinedEmail();
      provider.sendHtml({ to: { email }, subject: m.subject, html: m.html }).catch((err) => logger.error({ err: String(err) }, "batch: waitlist confirmation failed"));
    }
    logger.info({ batch: BATCH_CURRENT }, "batch: waitlist join");
    return { joined: true };
  },

  waitlist: () => prisma.batchWaitlist.findMany({ where: { batch: BATCH_CURRENT }, orderBy: { createdAt: "desc" } }),

  // Runs by itself when applications open (batch.jobs); the desk can also press it. Only people not yet emailed are sent to, so it is safe to press again.
  async notifyWaitlist() {
    if (!batchIsOpen()) throw new AppError(`Applications are not open yet. They open ${BATCH_STARTS}, 00:00 WIB.`, 409);
    const provider = getEmailProvider();
    if (!provider) throw new AppError("Email is not configured on this server", 503);
    const rows = await prisma.batchWaitlist.findMany({ where: { batch: BATCH_CURRENT, notifiedAt: null }, select: { id: true, email: true } });
    const m = batchWaitlistOpenEmail();
    let sent = 0;
    let failed = 0;
    // ponytail: sequential sends, fine for a few thousand; batch through the provider's bulk API if the list gets bigger.
    for (const r of rows) {
      // Marked before sending, so the job and the button can never email someone twice.
      const { count } = await prisma.batchWaitlist.updateMany({ where: { id: r.id, notifiedAt: null }, data: { notifiedAt: new Date() } });
      if (!count) continue;
      try {
        await provider.sendHtml({ to: { email: r.email }, subject: m.subject, html: m.html });
        sent++;
      } catch (err) {
        failed++;
        await prisma.batchWaitlist.update({ where: { id: r.id }, data: { notifiedAt: null } });
        logger.error({ err: String(err), id: r.id }, "batch: waitlist open email failed");
      }
    }
    if (rows.length) logger.info({ sent, failed }, "batch: waitlist notified");
    return { sent, failed };
  },

  // Stream results: email everyone accepted on the stream form who has not been emailed yet.
  // The sent mark lives in answers.notifiedAt (no migration), so pressing again only retries failures.
  async notifyStream() {
    const provider = getEmailProvider();
    if (!provider) throw new AppError("Email is not configured on this server", 503);
    const rows = await prisma.batchApplication.findMany({ where: { batch: STREAM_BATCH, status: "accepted" }, select: { id: true, email: true, name: true, answers: true } });
    const todo = rows.filter((r) => !(r.answers as { notifiedAt?: string } | null)?.notifiedAt);
    let sent = 0;
    for (const r of todo) {
      try {
        const m = streamAcceptedEmail(r.name);
        await provider.sendHtml({ to: { email: r.email }, subject: m.subject, html: m.html });
        await prisma.batchApplication.update({ where: { id: r.id }, data: { answers: { ...(r.answers as object), notifiedAt: new Date().toISOString() } } });
        sent++;
      } catch (err) {
        logger.error({ err: String(err), id: r.id }, "batch: stream result email failed");
      }
    }
    logger.info({ sent, failed: todo.length - sent }, "batch: stream results sent");
    return { sent, failed: todo.length - sent };
  },

  // Stream form, step 1: save name, email and Telegram right away as a "started" row.
  // A finished application is never reset by someone re-entering the same email.
  async streamLead(input: StreamLeadInput) {
    const key = { batch_email: { batch: STREAM_BATCH, email: input.email } };
    const existing = await prisma.batchApplication.findUnique({ where: key, select: { id: true, status: true } });
    if (existing && existing.status !== "started") return { id: existing.id, done: true };
    const row = await prisma.batchApplication.upsert({
      where: key,
      update: { name: input.name, contact: input.telegram },
      create: { batch: STREAM_BATCH, email: input.email, name: input.name, contact: input.telegram, answers: {}, status: "started" },
    });
    return { id: row.id, done: false };
  },

  // Stream form, steps 2 and 3. The id from step 1 plus the matching email identifies the row.
  async streamSubmit(input: StreamSubmitInput) {
    const row = await prisma.batchApplication.findUnique({ where: { id: input.id }, select: { email: true, batch: true, status: true } });
    if (!row || row.batch !== STREAM_BATCH || row.email !== input.email) throw new AppError("Start again from step 1.", 404);
    if (row.status !== "started" && row.status !== "submitted") throw new AppError("This application has already been reviewed.", 409);
    await prisma.batchApplication.update({
      where: { id: input.id },
      data: { answers: { ...input.answers, follow: input.follow }, status: "submitted" },
    });
    // ponytail: the number is the count of finished rows, so two people finishing in the same instant can share one. Cosmetic only.
    const number = await prisma.batchApplication.count({ where: { batch: STREAM_BATCH, status: { not: "started" } } });
    logger.info({ id: input.id, number }, "batch: stream application submitted");
    return { number };
  },
};
