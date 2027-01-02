import { describe, it, expect, vi, beforeEach } from "vitest";

const db = vi.hoisted(() => ({
  batchApplication: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  batchWaitlist: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() },
}));
const mail = vi.hoisted(() => ({ sendHtml: vi.fn().mockResolvedValue({ provider: "test", messageId: "m" }) }));
const notify = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/config/database.js", () => ({ prisma: db }));
vi.mock("@/integrations/email/index.js", () => ({
  getEmailProvider: () => mail,
  batchWaitlistJoinedEmail: () => ({ subject: "joined", html: "" }),
  batchWaitlistOpenEmail: () => ({ subject: "open", html: "" }),
  batchReceivedEmail: () => ({ subject: "received", html: "" }),
  batchUnfinishedEmail: () => ({ subject: "finish", html: "" }),
  streamAcceptedEmail: () => ({ subject: "seat", html: "" }),
}));
vi.mock("@/integrations/whatsapp/notify.js", () => ({ notifyBatchApplicationWhatsApp: notify, notifyBatchPaymentWhatsApp: vi.fn() }));

import { dueJobs } from "../batch.jobs.js";
import { batchService } from "../batch.service.js";

const input = {
  email: "a@b.co",
  name: "Ada Lovelace",
  contact: "@ada_lovelace",
  answers: { experience: "3-5" as const, markets: ["forex" as const], broker: "exness" as const, process: "x".repeat(80), goal: "y".repeat(40) },
};

describe("batchService.submit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.setSystemTime(new Date("2027-01-04T09:00:00+07:00"));
    db.batchApplication.upsert.mockResolvedValue({ id: "id-1" });
  });

  it("refuses applications before registration opens", async () => {
    vi.setSystemTime(new Date("2027-01-03T23:59:59+07:00"));
    await expect(batchService.submit(input)).rejects.toMatchObject({ statusCode: 403 });
    expect(db.batchApplication.upsert).not.toHaveBeenCalled();
  });

  it("creates the application and pings the group once", async () => {
    db.batchApplication.findUnique.mockResolvedValue(null);
    await expect(batchService.submit(input)).resolves.toMatchObject({ id: "id-1" });
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("lets an unreviewed applicant resubmit without a second ping", async () => {
    db.batchApplication.findUnique.mockResolvedValue({ status: "submitted" });
    await batchService.submit(input);
    expect(db.batchApplication.upsert).toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("refuses to overwrite an application the desk already reviewed", async () => {
    db.batchApplication.findUnique.mockResolvedValue({ status: "declined" });
    await expect(batchService.submit(input)).rejects.toMatchObject({ statusCode: 409 });
    expect(db.batchApplication.upsert).not.toHaveBeenCalled();
  });
});

describe("batch waitlist", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.setSystemTime(new Date("2026-12-03T10:00:00+07:00"));
  });

  it("adds a new email and confirms it once", async () => {
    db.batchWaitlist.findUnique.mockResolvedValue(null);
    await batchService.joinWaitlist({ email: "a@b.co" });
    expect(db.batchWaitlist.create).toHaveBeenCalledTimes(1);
    expect(mail.sendHtml).toHaveBeenCalledTimes(1);
  });

  it("treats a second join as a no-op", async () => {
    db.batchWaitlist.findUnique.mockResolvedValue({ id: "w1" });
    await batchService.joinWaitlist({ email: "a@b.co" });
    expect(db.batchWaitlist.create).not.toHaveBeenCalled();
    expect(mail.sendHtml).not.toHaveBeenCalled();
  });

  it("will not email the waitlist before applications open", async () => {
    await expect(batchService.notifyWaitlist()).rejects.toMatchObject({ statusCode: 409 });
    expect(mail.sendHtml).not.toHaveBeenCalled();
  });

  it("emails everyone not yet notified and marks them", async () => {
    vi.setSystemTime(new Date("2027-01-04T00:00:01+07:00"));
    db.batchWaitlist.findMany.mockResolvedValue([{ id: "w1", email: "a@b.co" }, { id: "w2", email: "c@d.co" }]);
    db.batchWaitlist.updateMany.mockResolvedValue({ count: 1 });
    await expect(batchService.notifyWaitlist()).resolves.toEqual({ sent: 2, failed: 0 });
    expect(db.batchWaitlist.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ notifiedAt: null }) }));
    expect(db.batchWaitlist.updateMany).toHaveBeenCalledTimes(2);
  });

  it("skips someone another run already claimed, and frees them again if the email fails", async () => {
    vi.setSystemTime(new Date("2027-01-04T00:00:01+07:00"));
    db.batchWaitlist.findMany.mockResolvedValue([{ id: "w1", email: "a@b.co" }, { id: "w2", email: "c@d.co" }]);
    db.batchWaitlist.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 });
    mail.sendHtml.mockRejectedValueOnce(new Error("down"));
    await expect(batchService.notifyWaitlist()).resolves.toEqual({ sent: 0, failed: 1 });
    expect(mail.sendHtml).toHaveBeenCalledTimes(1);
    expect(db.batchWaitlist.update).toHaveBeenCalledWith({ where: { id: "w2" }, data: { notifiedAt: null } });
  });
});

describe("step by step application", () => {
  const id = "3f6c1e9a-2b7d-4c1e-9a8b-1c2d3e4f5a6b";
  const at = new Date("2027-01-04T09:00:00+07:00");
  beforeEach(() => {
    vi.resetAllMocks();
    notify.mockResolvedValue(undefined);
    vi.setSystemTime(new Date("2027-01-04T14:00:00+07:00"));
  });

  it("saves the email alone, and only once registration is open", async () => {
    db.batchApplication.upsert.mockResolvedValue({ id, status: "started" });
    await expect(batchService.start({ email: "a@b.co" })).resolves.toEqual({ id, done: false });
    vi.setSystemTime(new Date("2027-01-03T23:59:59+07:00"));
    await expect(batchService.start({ email: "a@b.co" })).rejects.toMatchObject({ statusCode: 403 });
  });

  it("adds a step to what is saved, and refuses another email or a sent application", async () => {
    const row = { email: "a@b.co", batch: "2027", status: "started", answers: { remindedAt: "x" } };
    const trading = { experience: "1-3" as const, markets: ["forex" as const], broker: "none" as const };
    db.batchApplication.findUnique.mockResolvedValue(row);
    await batchService.saveStep({ id, email: "a@b.co", trading });
    expect(db.batchApplication.update).toHaveBeenCalledWith({ where: { id }, data: { answers: { remindedAt: "x", ...trading } } });
    await expect(batchService.saveStep({ id, email: "z@b.co", trading })).rejects.toMatchObject({ statusCode: 404 });
    db.batchApplication.findUnique.mockResolvedValue({ ...row, status: "submitted" });
    await expect(batchService.saveStep({ id, email: "a@b.co", trading })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("turns a started row into an application, pings once and keeps the reminder mark", async () => {
    db.batchApplication.findUnique.mockResolvedValue({ status: "started", answers: { remindedAt: "x" } });
    db.batchApplication.upsert.mockResolvedValue({ id });
    mail.sendHtml.mockResolvedValue({ provider: "test", messageId: "m" });
    await batchService.submit(input);
    expect(db.batchApplication.upsert.mock.calls[0]![0].update).toMatchObject({ status: "submitted", answers: { remindedAt: "x" } });
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("reminds once, skipping people already reminded or who just moved on", async () => {
    db.batchApplication.findMany.mockResolvedValue([
      { id: "1", email: "a@b.co", answers: {}, updatedAt: at },
      { id: "2", email: "b@b.co", answers: { remindedAt: "x" }, updatedAt: at },
      { id: "3", email: "c@b.co", answers: {}, updatedAt: at },
    ]);
    db.batchApplication.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    await expect(batchService.remindUnfinished()).resolves.toEqual({ sent: 1 });
    expect(mail.sendHtml.mock.calls.map((c) => c[0].to.email)).toEqual(["a@b.co"]);
  });

  it("knows when each email is due", () => {
    const due = (t: string) => dueJobs(Date.parse(t));
    expect(due("2027-01-03T23:59:00+07:00")).toEqual({ openEmail: false, reminders: false });
    expect(due("2027-01-04T00:00:00+07:00")).toEqual({ openEmail: true, reminders: false });
    expect(due("2027-01-04T09:00:00+07:00")).toEqual({ openEmail: false, reminders: true });
    expect(due("2027-01-04T21:00:00+07:00")).toEqual({ openEmail: false, reminders: false });
  });
});

describe("stream form", () => {
  const id = "3f6c1e9a-2b7d-4c1e-9a8b-1c2d3e4f5a6b";
  const lead = { name: "Ada Lovelace", email: "a@b.co", telegram: "@ada" };
  const submit = { id, email: "a@b.co", answers: input.answers, follow: { instagram: "https://x.co/ig.png" } };

  beforeEach(() => {
    vi.clearAllMocks();
    db.batchApplication.upsert.mockResolvedValue({ id });
    db.batchApplication.count.mockResolvedValue(42);
  });

  it("saves step 1 as a started row", async () => {
    db.batchApplication.findUnique.mockResolvedValue(null);
    await expect(batchService.streamLead(lead)).resolves.toEqual({ id, done: false });
    expect(db.batchApplication.upsert.mock.calls[0]![0].create.status).toBe("started");
  });

  it("never resets a finished application from step 1", async () => {
    db.batchApplication.findUnique.mockResolvedValue({ id, status: "submitted" });
    await expect(batchService.streamLead(lead)).resolves.toEqual({ id, done: true });
    expect(db.batchApplication.upsert).not.toHaveBeenCalled();
  });

  it("finishes the application and returns its number", async () => {
    db.batchApplication.findUnique.mockResolvedValue({ email: "a@b.co", batch: "stream-2026-12-06", status: "started" });
    await expect(batchService.streamSubmit(submit)).resolves.toEqual({ number: 42 });
    expect(db.batchApplication.update.mock.calls[0]![0].data.status).toBe("submitted");
  });

  it("refuses a submit whose email does not match step 1", async () => {
    db.batchApplication.findUnique.mockResolvedValue({ email: "other@b.co", batch: "stream-2026-12-06", status: "started" });
    await expect(batchService.streamSubmit(submit)).rejects.toMatchObject({ statusCode: 404 });
    expect(db.batchApplication.update).not.toHaveBeenCalled();
  });
});

describe("batchService.notifyStream", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("emails accepted stream rows once, skipping ones already emailed", async () => {
    db.batchApplication.findMany.mockResolvedValue([
      { id: "s1", email: "a@b.co", name: "Ada", answers: { goal: "x" } },
      { id: "s2", email: "c@d.co", name: "Cy", answers: { notifiedAt: "2026-12-06T09:00:00Z" } },
    ]);
    await expect(batchService.notifyStream()).resolves.toEqual({ sent: 1, failed: 0 });
    expect(db.batchApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: "accepted" }) }));
    expect(mail.sendHtml).toHaveBeenCalledTimes(1);
    expect(db.batchApplication.update).toHaveBeenCalledWith({ where: { id: "s1" }, data: { answers: expect.objectContaining({ goal: "x", notifiedAt: expect.any(String) }) } });
  });
});
