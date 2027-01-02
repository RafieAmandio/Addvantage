import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ BINGX_API_KEY: "k" as string | undefined, BINGX_API_SECRET: "s" }));
vi.mock("@/config/env.js", () => ({ env }));
vi.mock("@/config/logger.js", () => ({ logger: { warn: vi.fn() } }));
import { bingxSteps } from "../bingx.js";

const user = (o = {}) => ({ code: 0, data: { uid: 123456, inviteResult: true, kycResult: "true", trade: true, ...o } });
const SINCE = 1000;
/** Answers each question by its path. */
const bingx = (relation: object, list: object[] | null = []) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => Response.json(String(u).includes("inviteRelationCheck") ? relation : { code: 0, data: list && { list, total: list.length } }));
const dep = (currencyAmountVolume: string, o = {}) => ({ currencyName: "USDT", currencyAmountVolume, bizTime: 2000, ...o });
afterEach(() => {
  vi.restoreAllMocks();
  env.BINGX_API_KEY = "k";
});

describe("how far someone is on BingX", () => {
  it("signs every question", async () => {
    const f = bingx(user());
    await bingxSteps("123456", SINCE);
    for (const [u] of f.mock.calls) {
      const [signed, signature] = new URL(String(u)).search.slice(1).split("&signature=");
      expect(signature).toBe(createHmac("sha256", "s").update(signed!).digest("hex"));
      expect(signed).toContain("uid=123456");
    }
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("adds up dollars deposited since the start, and nothing else", async () => {
    bingx(user(), [dep("600.5"), dep("399.5", { currencyName: "USDC" }), dep("5", { currencyName: "BTC" }), dep("9000", { bizTime: 999 })]);
    expect(await bingxSteps("123456", SINCE)).toEqual({ ours: true, kyc: true, deposit: 1000, traded: true });
    bingx(user({ kycResult: "false", trade: false }), null);
    expect(await bingxSteps("123456", SINCE)).toEqual({ ours: true, kyc: false, deposit: 0, traded: false });
  });

  it("stops at someone who isn't under us", async () => {
    const f = bingx(user({ inviteResult: false }));
    expect((await bingxSteps("123456", SINCE))?.ours).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("says it doesn't know rather than no", async () => {
    bingx({ code: 100413, msg: "Incorrect apiKey" });
    expect(await bingxSteps("123456", SINCE)).toBeNull();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("down"));
    expect(await bingxSteps("123456", SINCE)).toBeNull();
    env.BINGX_API_KEY = undefined;
    const f = bingx(user());
    f.mockClear();
    expect(await bingxSteps("123456", SINCE)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});
