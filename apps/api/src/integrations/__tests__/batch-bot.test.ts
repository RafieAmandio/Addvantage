import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ BATCH_BOT_TOKEN: "t", BATCH_BOT_USERNAME: "batch_bot" as string | undefined, SITE_URL: "https://x.co" }));
const app = vi.hoisted(() => ({ findMany: vi.fn(), updateMany: vi.fn() }));
vi.mock("@/config/env.js", () => ({ env }));
vi.mock("@/config/logger.js", () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/config/database.js", () => ({ prisma: { batchApplication: app } }));
import { onBatchUpdate, sendBatchChat } from "../telegram/batch-bot.js";

const fetched = vi.spyOn(globalThis, "fetch");
const sent = () => fetched.mock.calls.map(([, o]) => JSON.parse(String(o!.body)));
const start = (username?: string, type = "private") => ({ update_id: 1, message: { chat: { id: 7, type }, from: { username }, text: "/start batch" } });
beforeEach(() => {
  vi.clearAllMocks();
  fetched.mockImplementation(async () => Response.json({ ok: true, result: {} }));
});

describe("the batch bot", () => {
  it("connects someone by their own username and opens their seat", async () => {
    app.findMany.mockResolvedValue([{ id: "a", status: "accepted", payToken: "p" }]);
    await onBatchUpdate(start("Ada"));
    expect(app.findMany.mock.calls[0]![0].where.contact).toEqual({ equals: "@Ada", mode: "insensitive" });
    expect(app.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["a"] } }, data: { telegramChatId: "7" } });
    expect(sent()[0].reply_markup.inline_keyboard[0][0].url).toBe("https://x.co/batch/pay/p");
  });

  it("connects nobody without a matching username, and ignores groups", async () => {
    app.findMany.mockResolvedValue([]);
    await onBatchUpdate(start("stranger"));
    await onBatchUpdate(start(undefined));
    await onBatchUpdate(start("Ada", "group"));
    expect(app.updateMany).not.toHaveBeenCalled();
    expect(sent()).toHaveLength(2);
  });

  it("falls back to text when the picture can't be sent, and never throws", async () => {
    fetched.mockImplementation(async (u) => Response.json({ ok: !String(u).includes("sendAnimation"), result: {} }));
    await sendBatchChat("7", { text: "hi", art: "https://x.co/a.gif" });
    expect(sent().at(-1).text).toBe("hi");
    fetched.mockRejectedValue(new Error("down"));
    await sendBatchChat("7", { text: "hi" });
  });
});
