import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { USDT_WALLET } from "@tradevantage/shared/schema";

vi.mock("@/config/database.js", () => ({ prisma: {} }));
import { fromUnits, incomingUsdt } from "@/integrations/payment/tron.js";
import { runBatchJobs } from "../batch.jobs.js";
import { answerTime, batchSeatsService as seats, priceFor } from "../batch-seats.service.js";
import { batchService } from "../batch.service.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("price and timer", () => {
  it("takes the referral off, then a few cents to tell people apart", () => {
    expect(priceFor(0, 1)).toEqual({ usdt: "849.99", idr: 18_000_000 });
    expect(priceFor(10, 199)).toEqual({ usdt: "763.01", idr: 16_200_000 });
    for (let i = 0; i < 200; i++) expect(Number(priceFor(0).usdt)).toBeLessThan(850);
  });

  it("answers between 45 minutes and 2 hours later", () => {
    for (let i = 0; i < 200; i++) {
      const min = answerTime(0).getTime() / 60_000;
      expect(min).toBeGreaterThanOrEqual(45);
      expect(min).toBeLessThanOrEqual(120);
    }
  });
});

describe("reading the wallet", () => {
  const row = (o = {}) => ({ transaction_id: "t", block_timestamp: 1, to: USDT_WALLET, type: "Transfer", value: "849630000", token_info: { address: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t" }, ...o });

  it("keeps amounts exact", () => {
    expect(fromUnits("849630000")).toBe("849.630000");
    expect(fromUnits("5")).toBe("0.000005");
  });

  it("counts only real USDT sent to our wallet", async () => {
    const data = [row(), row({ token_info: { address: "TFAKE" } }), row({ to: "TOTHER" }), row({ type: "Approval" })];
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ success: true, data }));
    await expect(incomingUsdt(new Date(0))).resolves.toEqual([{ txId: "t", amount: "849.630000", sentAt: new Date(1) }]);
  });

  it("throws when the wallet can't be read", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 503 }));
    await expect(incomingUsdt(new Date(0))).rejects.toThrow("503");
  });
});

describe("a round of jobs", () => {
  beforeEach(() => {
    vi.spyOn(batchService, "notifyWaitlist").mockResolvedValue({ sent: 0, failed: 0 });
    vi.spyOn(batchService, "remindUnfinished").mockResolvedValue({ sent: 0 });
    for (const k of ["remindToPay", "releaseUnpaid", "answerDue"] as const) vi.spyOn(seats, k).mockResolvedValue(undefined);
    vi.spyOn(seats, "fillFromLine").mockResolvedValue(0);
  });

  it("takes no seat away while payments can't be checked, and still answers people", async () => {
    const check = vi.spyOn(seats, "checkTransfers").mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(undefined);
    const now = Date.parse("2027-01-08T10:01:00+07:00");
    await runBatchJobs(now);
    expect(seats.releaseUnpaid).not.toHaveBeenCalled();
    expect(seats.answerDue).toHaveBeenCalledTimes(1);
    await runBatchJobs(now);
    expect(check).toHaveBeenCalledTimes(2);
    expect(seats.releaseUnpaid).toHaveBeenCalledTimes(1);
  });
});
