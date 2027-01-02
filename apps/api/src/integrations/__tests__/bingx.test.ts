import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ BINGX_API_KEY: "k" as string | undefined, BINGX_API_SECRET: "s" }));
vi.mock("@/config/env.js", () => ({ env }));
vi.mock("@/config/logger.js", () => ({ logger: { warn: vi.fn() } }));
import { isOurBingxUid } from "../bingx.js";

const answer = (body: object) => vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(body));
afterEach(() => {
  vi.restoreAllMocks();
  env.BINGX_API_KEY = "k";
});

describe("is a BingX UID under TradeVantage", () => {
  it("signs the request and reads the answer", async () => {
    const f = answer({ code: 0, data: { uid: 123456, inviteResult: true } });
    expect(await isOurBingxUid("123456")).toBe(true);
    const url = new URL(String(f.mock.calls[0]![0]));
    const [signed, signature] = url.search.slice(1).split("&signature=");
    expect(signature).toBe(createHmac("sha256", "s").update(signed!).digest("hex"));
    expect(url.searchParams.get("uid")).toBe("123456");
    answer({ code: 0, data: { inviteResult: false } });
    expect(await isOurBingxUid("123456")).toBe(false);
  });

  it("says it doesn't know rather than no", async () => {
    answer({ code: 100413, msg: "Incorrect apiKey" });
    expect(await isOurBingxUid("123456")).toBeNull();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("down"));
    expect(await isOurBingxUid("123456")).toBeNull();
    env.BINGX_API_KEY = undefined;
    const f = answer({});
    f.mockClear();
    expect(await isOurBingxUid("123456")).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});
