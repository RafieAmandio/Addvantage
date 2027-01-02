import { createHmac } from "node:crypto";
import type { BingxSteps } from "@tradevantage/shared/schema";
import { env } from "@/config/env.js";
import { logger } from "@/config/logger.js";

const AGENT = "https://open-api.bingx.com/openApi/agent/v1";
const DOLLARS = new Set(["USDT", "USDC"]);

export const bingxConfigured = () => !!(env.BINGX_API_KEY && env.BINGX_API_SECRET);

/** A signed question to BingX as the partner account. Throws on anything but a good answer. */
async function ask<T>(path: string, params: Record<string, string | number>): Promise<T> {
  const query = Object.entries({ ...params, timestamp: Date.now() }).map(([k, v]) => `${k}=${v}`).sort().join("&");
  const signature = createHmac("sha256", env.BINGX_API_SECRET!).update(query).digest("hex");
  const res = await fetch(`${AGENT}/${path}?${query}&signature=${signature}`, { headers: { "X-BX-APIKEY": env.BINGX_API_KEY! }, signal: AbortSignal.timeout(8_000) });
  const json = (await res.json()) as { code?: number; msg?: string; data?: T };
  if (json.code !== 0) throw new Error(`BingX ${json.code}: ${json.msg}`);
  return json.data as T;
}

/**
 * How far someone is in the BingX race: under TradeVantage, KYC, dollars deposited since `since`, and any trade.
 * null means we could not find out (no key, BingX down, or an error answer), so nothing is decided on it.
 */
export async function bingxSteps(uid: string, since: number): Promise<BingxSteps | null> {
  if (!bingxConfigured()) return null;
  try {
    const u = await ask<{ inviteResult?: unknown; kycResult?: unknown; trade?: unknown } | null>("account/inviteRelationCheck", { uid });
    const yes = (v: unknown) => String(v) === "true"; // BingX documents some of these as text
    if (u?.inviteResult === undefined) throw new Error("BingX: no answer about this UID");
    if (!yes(u.inviteResult)) return { ours: false, kyc: false, deposit: 0, traded: false };
    // ponytail: the newest 100 deposits, and only USDT and USDC; the desk can mark anything else by hand.
    const d = await ask<{ list?: { currencyName: string; currencyAmountVolume: string | number; bizTime: number }[] | null } | null>("asset/depositDetailList", { uid, bizType: 1, startTime: since, endTime: Math.max(Date.now(), since + 1), pageIndex: 1, pageSize: 100 });
    const deposit = (d?.list ?? []).filter((x) => DOLLARS.has(x.currencyName) && x.bizTime >= since).reduce((sum, x) => sum + Number(x.currencyAmountVolume), 0);
    return { ours: true, kyc: yes(u.kycResult), deposit: Math.round(deposit * 100) / 100, traded: yes(u.trade) };
  } catch (err) {
    logger.warn({ err: String(err) }, "bingx: check gave no answer");
    return null;
  }
}
