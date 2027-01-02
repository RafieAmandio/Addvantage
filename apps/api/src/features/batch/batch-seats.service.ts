import { randomInt, randomUUID } from "node:crypto";
import { Prisma } from "@tradevantage/db";
import { prisma } from "@/config/database.js";
import { logger } from "@/config/logger.js";
import { AppError } from "@/core/errors/index.js";
import {
  batchFullEmail,
  batchPaidEmail,
  batchPayReminderEmail,
  batchReleasedEmail,
  batchSeatEmail,
  getEmailProvider,
} from "@/integrations/email/index.js";
import { bingxConfigured, bingxSteps } from "@/integrations/bingx.js";
import { sendBatchChat, type BatchChat } from "@/integrations/telegram/batch-bot.js";
import { incomingUsdt } from "@/integrations/payment/tron.js";
import { getStorageProvider } from "@/integrations/storage/index.js";
import { notifyBatchPaymentWhatsApp } from "@/integrations/whatsapp/notify.js";
import {
  BATCH_ANSWER_MINUTES,
  BATCH_CURRENT,
  BATCH_OPENS_AT,
  BATCH_PAY_DAYS,
  BATCH_PRICE,
  BATCH_RACE,
  BATCH_SEATS,
  bingxFinished,
  type BatchPayView,
  type BatchReferralInput,
  type BatchStatus,
  type BingxSteps,
} from "@tradevantage/shared/schema";

const HOUR = 3600_000;
const PROOF_BUCKET = "payment-proofs";
const RETRY_MS = 30 * 60_000;
const batch = BATCH_CURRENT;

type Mail = { subject: string; html: string; chat: BatchChat };
type To = { email: string; telegramChatId: string | null };
async function send(email: string, m: Mail) {
  const provider = getEmailProvider();
  if (!provider) throw new Error("no email provider");
  await provider.sendHtml({ to: { email }, subject: m.subject, html: m.html });
}
/** The email, and the same on Telegram for whoever connected it. */
const trySend = (to: To, m: Mail, what: string) =>
  send(to.email, m).then(
    () => {
      void sendBatchChat(to.telegramChatId, m.chat);
      return true;
    },
    (err) => {
      logger.error({ err: String(err) }, `batch: ${what} email failed`);
      return false;
    },
  );

export const answerTime = (now = Date.now()) => new Date(now + randomInt(BATCH_ANSWER_MINUTES.min * 60, BATCH_ANSWER_MINUTES.max * 60 + 1) * 1000);

/** The price after a referral, then up to $1.99 less in USDT so that every open amount is different. */
export function priceFor(percent: number, cents = randomInt(1, 200)) {
  const keep = (100 - percent) / 100;
  return {
    usdt: ((Math.round(BATCH_PRICE.usdt * 100 * keep) - cents) / 100).toFixed(2),
    idr: Math.round((BATCH_PRICE.idr * keep) / 1000) * 1000,
  };
}

const seatsTaken = () => prisma.batchApplication.count({ where: { batch, status: { in: ["accepted", "paid"] } } });
/** The lowest seat number nobody holds, or null when every one is taken. The database refuses a number given twice. */
async function freeSeat() {
  const held = new Set((await prisma.batchApplication.findMany({ where: { batch, seatNo: { not: null } }, select: { seatNo: true } })).map((r) => r.seatNo));
  for (let n = 1; n <= BATCH_SEATS; n++) if (!held.has(n)) return n;
  return null;
}
const PERSON = { id: true, email: true, telegramChatId: true, name: true, status: true, decideAt: true, referralPercent: true } as const;
type Person = { id: string; email: string; telegramChatId: string | null; name: string; status: string; decideAt: Date | null; referralPercent: number };

/** Holds a seat and emails the payment link. If the email fails nothing is held, and it is tried again later. */
async function giveSeat(p: Person, now: number): Promise<boolean> {
  const payBy = new Date(now + BATCH_PAY_DAYS * 24 * HOUR);
  const token = randomUUID();
  let seatNo: number | null = null;
  const hold = async (tries = 8): Promise<number> => {
    seatNo = await freeSeat();
    if (!seatNo) return 0;
    const price = priceFor(p.referralPercent);
    try {
      const { count } = await prisma.batchApplication.updateMany({
        where: { id: p.id, status: p.status },
        data: { status: "accepted", seatNo, acceptedAt: new Date(now), payBy, payToken: token, payUsdt: price.usdt, payIdr: price.idr, payReminded: 0, receiptPath: null, paymentMethod: null },
      });
      return count;
    } catch (err) {
      // Someone else holds this exact amount or just took this seat: draw another.
      if ((err as { code?: string }).code === "P2002" && tries > 1) return hold(tries - 1);
      throw err;
    }
  };
  if (!(await hold())) return false;
  if (await trySend(p, batchSeatEmail({ token, payBy, name: p.name, seatNo, raceLeft: await raceLeft() }), "seat")) return true;
  await prisma.batchApplication.update({
    where: { id: p.id },
    data: { status: p.status, seatNo: null, acceptedAt: null, payBy: null, payToken: null, payUsdt: null, payIdr: null, decideAt: new Date(now + RETRY_MS) },
  });
  return false;
}

async function markPaid(id: string, method: "usdt" | "bca") {
  const row = await prisma.batchApplication.findUnique({ where: { id }, select: { seatNo: true } });
  const { count } = await prisma.batchApplication.updateMany({ where: { id, paidAt: null }, data: { status: "paid", seatNo: row?.seatNo ?? (await freeSeat()), paidAt: new Date(), paymentMethod: method } });
  return count > 0;
}

const finished = { batch, bingxDoneAt: { not: null } };
/** 1 for whoever finished the BingX race first. */
const racePlace = async (doneAt: Date) => 1 + (await prisma.batchApplication.count({ where: { batch, bingxDoneAt: { lt: doneAt } } }));
const raceLeft = async () => Math.max(0, BATCH_RACE.winners - (await prisma.batchApplication.count({ where: finished })));

/** Writes down that a paid seat finished, once, and tells the group when there is a prize to send. */
async function finishRace(id: string, now: number) {
  // A millisecond apart at least, so two people never share a place.
  const last = await prisma.batchApplication.findFirst({ where: finished, orderBy: { bingxDoneAt: "desc" }, select: { bingxDoneAt: true } });
  const doneAt = new Date(Math.max(now, (last?.bingxDoneAt?.getTime() ?? 0) + 1));
  const { count } = await prisma.batchApplication.updateMany({ where: { id, status: "paid", bingxUid: { not: null }, bingxDoneAt: null }, data: { bingxDoneAt: doneAt } });
  if (!count) return false;
  const r = await prisma.batchApplication.findUniqueOrThrow({ where: { id }, select: { name: true, contact: true, bingxUid: true } });
  const place = await racePlace(doneAt);
  if (place <= BATCH_RACE.winners) {
    void notifyBatchPaymentWhatsApp(`BingX race: number ${place} of ${BATCH_RACE.winners}`, [`Name: ${r.name}`, `Telegram: ${r.contact}`, `BingX UID: ${r.bingxUid}`, `KYC, $${BATCH_RACE.deposit.toLocaleString("en-US")} deposit and a trade are done. Send $${BATCH_RACE.prize}.`], true);
  }
  return true;
}

/** Asks BingX how far one person is. No answer leaves everything as it was. */
async function checkRacer(id: string, now: number) {
  const r = await prisma.batchApplication.findUnique({ where: { id }, select: { bingxUid: true } });
  const steps = r?.bingxUid ? await bingxSteps(r.bingxUid, Date.parse(BATCH_OPENS_AT)) : null;
  if (!steps) return;
  // Only if they haven't typed another UID in the meantime.
  const { count } = await prisma.batchApplication.updateMany({ where: { id, bingxUid: r!.bingxUid }, data: { bingxSteps: { ...steps } } });
  if (count && bingxFinished(steps)) await finishRace(id, now);
}

export const batchSeatsService = {
  seatsTaken,

  /** Seats that opened up go to the people in line first: referrals, then whoever applied first. */
  async fillFromLine(now = Date.now()) {
    const free = BATCH_SEATS - (await seatsTaken());
    if (free <= 0) return 0;
    const line = await prisma.batchApplication.findMany({
      where: { batch, status: "waitlisted", OR: [{ decideAt: null }, { decideAt: { lte: new Date(now) } }] },
      orderBy: [{ referralPercent: "desc" }, { createdAt: "asc" }],
      take: free,
      select: PERSON,
    });
    let given = 0;
    for (const p of line) if (await giveSeat(p, now)) given++;
    return given;
  },

  /** Answers everyone whose timer ran out: a seat while there are seats, otherwise a place in line. */
  // Two servers at once (a deploy) still cannot give a 51st seat: seat numbers are unique and stop at BATCH_SEATS.
  async answerDue(now = Date.now()) {
    const due = await prisma.batchApplication.findMany({
      where: { batch, status: "submitted", decideAt: { lte: new Date(now) } },
      orderBy: { decideAt: "asc" },
      select: PERSON,
    });
    if (!due.length) return;
    let free = BATCH_SEATS - (await seatsTaken());
    for (const p of due) {
      if (free > 0) {
        if (await giveSeat(p, now)) free--;
        continue;
      }
      const { count } = await prisma.batchApplication.updateMany({ where: { id: p.id, status: "submitted" }, data: { status: "waitlisted" } });
      if (!count || (await trySend(p, batchFullEmail(p.name), "full"))) continue;
      await prisma.batchApplication.update({ where: { id: p.id }, data: { status: "submitted", decideAt: new Date(now + RETRY_MS) } });
    }
  },

  /** Two reminders: with two days left and on the last day. Never to someone whose receipt is being checked. */
  async remindToPay(now = Date.now()) {
    const rows = await prisma.batchApplication.findMany({
      where: { batch, status: "accepted", receiptPath: null, payReminded: { lt: 2 }, payBy: { gt: new Date(now), lte: new Date(now + 48 * HOUR) } },
      select: { id: true, name: true, email: true, telegramChatId: true, payBy: true, payToken: true, payReminded: true, seatNo: true },
    });
    if (!rows.length) return;
    const live = { left: BATCH_SEATS - (await seatsTaken()), inLine: await prisma.batchApplication.count({ where: { batch, status: "waitlisted" } }) };
    for (const r of rows) {
      const last = r.payBy!.getTime() - now <= 24 * HOUR;
      const stage = last ? 2 : 1;
      if (r.payReminded >= stage) continue;
      const { count } = await prisma.batchApplication.updateMany({ where: { id: r.id, status: "accepted", payReminded: r.payReminded }, data: { payReminded: stage } });
      if (count) await trySend(r, batchPayReminderEmail({ token: r.payToken!, payBy: r.payBy!, last, name: r.name, seatNo: r.seatNo, live }), "pay reminder");
    }
  },

  /** Deadline passed, no payment and no receipt: the seat is free again. */
  async releaseUnpaid(now = Date.now()) {
    const rows = await prisma.batchApplication.findMany({
      where: { batch, status: "accepted", receiptPath: null, payBy: { lte: new Date(now) } },
      select: { id: true, name: true, email: true, telegramChatId: true },
    });
    for (const r of rows) {
      const { count } = await prisma.batchApplication.updateMany({ where: { id: r.id, status: "accepted", receiptPath: null }, data: { status: "expired", seatNo: null } });
      if (count) await trySend(r, batchReleasedEmail(r.name), "released");
    }
  },

  /** Matches new USDT in the wallet to the person who was given that exact amount. Throws if the wallet can't be read. */
  async checkTransfers(now = Date.now()) {
    const open = await prisma.batchApplication.count({ where: { batch, payUsdt: { not: null }, paidAt: null } });
    if (!open) return;
    const since = new Date(Math.max(now - 7 * 24 * HOUR, Date.parse(BATCH_OPENS_AT)));
    const all = await incomingUsdt(since);
    const seen = new Set((await prisma.batchTransfer.findMany({ where: { txId: { in: all.map((t) => t.txId) } }, select: { txId: true } })).map((t) => t.txId));
    for (const t of all) {
      // Under $10 is dust or spam, never a seat.
      if (seen.has(t.txId) || Number(t.amount) < 10) continue;
      const match = await prisma.batchApplication.findFirst({
        where: { batch, payUsdt: t.amount, paidAt: null, acceptedAt: { lte: t.sentAt } },
        select: { id: true, name: true, email: true, telegramChatId: true, status: true, seatNo: true, payToken: true, bingxUid: true },
      });
      const seatNo = match && (match.seatNo ?? (await freeSeat()));
      // Recorded and paid together, so a transfer can neither be counted twice nor lost in between.
      const ok = await prisma
        .$transaction([
          prisma.batchTransfer.create({ data: { txId: t.txId, amount: t.amount, sentAt: t.sentAt, applicationId: match?.id ?? null } }),
          ...(match ? [prisma.batchApplication.update({ where: { id: match.id }, data: { status: "paid", seatNo, paidAt: new Date(), paymentMethod: "usdt" } })] : []),
        ])
        .then(
          () => true,
          (err) => {
            if ((err as { code?: string }).code === "P2002") return false; // another server had it first
            throw err;
          },
        );
      if (!ok) continue;
      const amount = `$${Number(t.amount)} USDT`;
      const link = `https://tronscan.org/#/transaction/${t.txId}`;
      if (!match) {
        void notifyBatchPaymentWhatsApp("USDT arrived, no match", [`Amount: ${amount}`, "No open seat has this exact amount. Check who sent it.", link], true);
        continue;
      }
      logger.info({ id: match.id }, "batch: paid in usdt");
      await trySend(match, batchPaidEmail({ ...match, seatNo, raceLeft: await raceLeft() }), "paid");
      const late = match.status !== "accepted";
      void notifyBatchPaymentWhatsApp("Batch seat paid", [`Name: ${match.name}`, `Amount: ${amount}`, `Seats taken: ${await seatsTaken()} of ${BATCH_SEATS}`, late ? "Paid after the seat was released, so check the seat count." : "", link].filter(Boolean), late);
    }
  },

  async payView(token: string): Promise<BatchPayView> {
    const r = await prisma.batchApplication.findUnique({
      where: { payToken: token },
      select: { name: true, status: true, payBy: true, payUsdt: true, payIdr: true, referralPercent: true, receiptPath: true, seatNo: true, bingxUid: true, bingxSteps: true, bingxDoneAt: true },
    });
    if (!r?.payBy) throw new AppError("Payment page not found", 404);
    return { name: r.name, seatNo: r.seatNo, status: r.status as BatchStatus, payBy: r.payBy.toISOString(), usdt: Number(r.payUsdt), idr: r.payIdr ?? 0, percent: r.referralPercent, hasReceipt: !!r.receiptPath, bingx: { uid: r.bingxUid, steps: r.bingxSteps as BingxSteps | null, place: r.bingxDoneAt && (await racePlace(r.bingxDoneAt)), left: await raceLeft() } };
  },

  /** Their BingX UID for the race. Optional, and it can be changed until they have finished. */
  async addBingx(token: string, uid: string, now = Date.now()) {
    const r = await prisma.batchApplication.findUnique({ where: { payToken: token }, select: { id: true, status: true, bingxUid: true, bingxDoneAt: true } });
    if (!r) throw new AppError("Payment page not found", 404);
    if (r.status !== "accepted" && r.status !== "paid") throw new AppError("This seat was released.", 409);
    if (r.bingxDoneAt) throw new AppError("You already finished with this UID.", 409);
    try {
      if (r.bingxUid !== uid) await prisma.batchApplication.update({ where: { id: r.id }, data: { bingxUid: uid, bingxSteps: Prisma.DbNull } });
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") throw new AppError("Someone else already added this UID.", 409);
      throw err;
    }
    await checkRacer(r.id, now);
  },

  /** Asks BingX about everyone still racing. Runs every minute, so the order people finish in is right to the minute. */
  async checkRace(now = Date.now()) {
    if (!bingxConfigured() || !(await raceLeft())) return;
    const rows = await prisma.batchApplication.findMany({
      where: { batch, status: { in: ["accepted", "paid"] }, bingxUid: { not: null }, bingxDoneAt: null },
      orderBy: { paidAt: "asc" },
      select: { id: true },
    });
    for (const r of rows) await checkRacer(r.id, now);
  },

  /** A BCA receipt: the seat stays held until the desk has checked the bank account. */
  async addReceipt(token: string, file: { buffer: Buffer; originalname: string; mimetype: string }) {
    const storage = getStorageProvider();
    if (!storage) throw new AppError("File uploads not configured", 503);
    const r = await prisma.batchApplication.findUnique({ where: { payToken: token }, select: { id: true, name: true, status: true, payIdr: true } });
    if (!r) throw new AppError("Payment page not found", 404);
    if (r.status !== "accepted") throw new AppError(r.status === "paid" ? "This seat is already paid." : "This seat was released.", 409);
    const up = await storage.upload({ buffer: file.buffer, originalName: file.originalname, contentType: file.mimetype, folder: "batch-receipt", bucket: PROOF_BUCKET, isPublic: false });
    const { count } = await prisma.batchApplication.updateMany({ where: { id: r.id, status: "accepted" }, data: { receiptPath: up.url, paymentMethod: "bca" } });
    if (!count) throw new AppError("This seat was released.", 409);
    void notifyBatchPaymentWhatsApp("BCA receipt to check", [`Name: ${r.name}`, `Amount: Rp ${(r.payIdr ?? 0).toLocaleString("en-US")}`, "Check the bank account, then press Confirm payment."], true);
  },

  // ---- the desk

  async receiptUrl(id: string) {
    const r = await prisma.batchApplication.findUnique({ where: { id }, select: { receiptPath: true } });
    if (!r?.receiptPath) throw new AppError("No receipt on file", 404);
    const storage = getStorageProvider();
    if (!storage?.getSignedUrl) throw new AppError("Signed URLs not supported by the storage provider", 503);
    return { url: await storage.getSignedUrl(r.receiptPath, 300, PROOF_BUCKET) };
  },

  /** The desk checked someone's BingX account itself: finished now, or not finished after all. */
  async markRace(id: string, done: boolean, now = Date.now()) {
    if (done) {
      if (!(await finishRace(id, now))) throw new AppError("Needs a paid seat and a BingX UID, and not finished yet.", 409);
      return;
    }
    await prisma.batchApplication.updateMany({ where: { id }, data: { bingxDoneAt: null } });
  },

  async confirmPayment(id: string, method: "usdt" | "bca") {
    const r = await prisma.batchApplication.findUnique({ where: { id }, select: { email: true, telegramChatId: true, name: true, batch: true, status: true } });
    if (!r || r.batch !== batch) throw new AppError("Application not found", 404);
    if (r.status !== "accepted" && r.status !== "expired") throw new AppError(`This application is ${r.status}`, 409);
    if (!(await markPaid(id, method))) throw new AppError("Already paid", 409);
    const seat = await prisma.batchApplication.findUniqueOrThrow({ where: { id }, select: { seatNo: true, payToken: true, bingxUid: true } });
    const emailSent = await trySend(r, batchPaidEmail({ ...seat, name: r.name, raceLeft: await raceLeft() }), "paid");
    void notifyBatchPaymentWhatsApp("Batch seat paid", [`Name: ${r.name}`, `Method: ${method.toUpperCase()}, confirmed by the desk`, `Seats taken: ${await seatsTaken()} of ${BATCH_SEATS}`]);
    return { emailSent };
  },

  /** The receipt is not good: the seat goes back to waiting for payment, with a day to fix it. */
  async rejectReceipt(id: string, now = Date.now()) {
    const r = await prisma.batchApplication.findUnique({ where: { id }, select: { status: true, payBy: true, receiptPath: true } });
    if (r?.status !== "accepted" || !r.receiptPath) throw new AppError("No receipt to reject", 409);
    const payBy = new Date(Math.max(r.payBy!.getTime(), now + 24 * HOUR));
    await prisma.batchApplication.update({ where: { id }, data: { receiptPath: null, paymentMethod: null, payBy } });
    return { payBy };
  },

  /** The desk hands out a seat itself. The seat limit still holds. */
  async acceptByDesk(id: string, now = Date.now()) {
    const p = await prisma.batchApplication.findUnique({ where: { id }, select: PERSON });
    if (!p) throw new AppError("Application not found", 404);
    if (!["submitted", "waitlisted", "declined", "expired"].includes(p.status)) throw new AppError(`This application is ${p.status}`, 409);
    if ((await seatsTaken()) >= BATCH_SEATS) throw new AppError(`All ${BATCH_SEATS} seats are taken`, 409);
    if (!(await giveSeat(p, now))) throw new AppError("The email could not be sent, so no seat was given. Try again.", 502);
  },

  async checkReferral(code: string | undefined) {
    if (!code) return { code: null, percent: 0 };
    const r = await prisma.batchReferralCode.findUnique({ where: { code } });
    if (!r?.active) throw new AppError("That referral code isn't valid. Check it or leave it empty.", 422);
    return { code: r.code, percent: r.percent };
  },
  referrals: () => prisma.batchReferralCode.findMany({ orderBy: { createdAt: "desc" } }),
  saveReferral: ({ code, ...data }: BatchReferralInput) => prisma.batchReferralCode.upsert({ where: { code }, update: data, create: { code, ...data } }),
};
