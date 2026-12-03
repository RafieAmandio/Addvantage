import { describe, it, expect, vi, beforeEach } from "vitest";

const db = vi.hoisted(() => ({
  batchApplication: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), findMany: vi.fn() },
  batchWaitlist: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), findMany: vi.fn() },
}));
const mail = vi.hoisted(() => ({ sendHtml: vi.fn().mockResolvedValue({ provider: "test", messageId: "m" }) }));
const notify = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/config/database.js", () => ({ prisma: db }));
vi.mock("@/integrations/email/index.js", () => ({
  getEmailProvider: () => mail,
  batchWaitlistJoinedEmail: () => ({ subject: "joined", html: "" }),
  batchWaitlistOpenEmail: () => ({ subject: "open", html: "" }),
}));
vi.mock("@/integrations/whatsapp/notify.js", () => ({ notifyBatchApplicationWhatsApp: notify }));

import { batchService } from "../batch.service.js";

const input = {
  email: "a@b.co",
  name: "Ada Lovelace",
  contact: "@ada",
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
