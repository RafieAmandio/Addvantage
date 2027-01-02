import { config } from "../lib/config";
import { logger } from "../lib/logger";

/**
 * Asks the API to sync every connected exchange account that is due. The API holds the key-encryption secret
 * and does the BingX calls; the worker only keeps time, so the secret lives in one service.
 */
export async function syncExchanges(): Promise<void> {
  if (!config.API_URL || !config.EXCHANGE_SYNC_TOKEN) return;
  const res = await fetch(`${config.API_URL.replace(/\/$/, "")}/exchanges/internal/sync-due`, {
    method: "POST",
    headers: { authorization: `Bearer ${config.EXCHANGE_SYNC_TOKEN}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`sync-due HTTP ${res.status}`);
  logger.info("exchange-sync: API accepted the run");
}
