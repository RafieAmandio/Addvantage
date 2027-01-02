import { createHmac } from "node:crypto";
import { env } from "@/config/env.js";
import { logger } from "@/config/logger.js";

const HOST = "https://open-api.bingx.com";
const PATH = "/openApi/agent/v1/account/inviteRelationCheck";

export const bingxConfigured = () => !!(env.BINGX_API_KEY && env.BINGX_API_SECRET);

/**
 * Is this UID under TradeVantage on BingX? Asked with the partner account's own key.
 * null means we could not find out (no key, BingX down, or an error answer), so a person has to look.
 */
export async function isOurBingxUid(uid: string): Promise<boolean | null> {
  if (!bingxConfigured()) return null;
  const query = `timestamp=${Date.now()}&uid=${uid}`;
  const signature = createHmac("sha256", env.BINGX_API_SECRET!).update(query).digest("hex");
  try {
    const res = await fetch(`${HOST}${PATH}?${query}&signature=${signature}`, { headers: { "X-BX-APIKEY": env.BINGX_API_KEY! }, signal: AbortSignal.timeout(8_000) });
    const json = (await res.json()) as { code?: number; msg?: string; data?: { inviteResult?: unknown } };
    const ours = json.data?.inviteResult;
    if (json.code === 0 && typeof ours === "boolean") return ours;
    logger.warn({ code: json.code, msg: json.msg }, "bingx: uid check gave no answer");
  } catch (err) {
    logger.warn({ err: String(err) }, "bingx: uid check failed");
  }
  return null;
}
