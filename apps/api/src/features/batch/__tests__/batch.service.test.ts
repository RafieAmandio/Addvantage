import { describe, it, expect, vi, beforeEach } from "vitest";

const db = vi.hoisted(() => ({
  batchApplication: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  batchWaitlist: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), findMany: vi.fn() },
}));
const mail = vi.hoisted(() => ({ sendHtml: vi.fn().mockResolvedValue({ provider: "test", messageId: "m" }) }));
const notify = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/config/database.js", () => ({ prisma: db }));
vi.mock("@/integrations/email/index.js", () => ({
  getEmailProvider: () => mail,
  batchWaitlistJoinedEmail: () => ({ subject: "joined", html: "" }),
  batchWaitlistOpenEmail: () => ({ subject: "open", html: "" }),
  streamAcceptedEmail: () => ({ subject: "seat", html: "" }),
}));
vi.mock("@/integrations/whatsapp/notify.js", () => ({ notifyBatchApplicationWhatsApp: notify }));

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
    await expect(batchService.submit(input)).resolves.toEqual({ id: "id-1" });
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
    await expect(batchService.notifyWaitlist()).resolves.toEqual({ sent: 2, failed: 0 });
    expect(db.batchWaitlist.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ notifiedAt: null }) }));
    expect(db.batchWaitlist.update).toHaveBeenCalledTimes(2);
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
