import { logger } from "@/config/logger.js";
import { AppError, NotFoundError } from "@/core/errors/index.js";
import { BingxError, PATHS, createBingxClient, type BingxClient } from "./bingx.client.js";
import { DAY, MAX_LOOKBACK, checkPermissions, fetchClosedTrades } from "./bingx.import.js";
import { decrypt, encrypt } from "./exchange.crypto.js";
import { exchangeRepository as repo } from "./exchange.repository.js";
import { ReportError, decodeReport, exnessRiskPct, parseReport } from "./exness.import.js";
import { journalRepository } from "../journal/journal.repository.js";

const EX = "bingx";
const aad = (userId: string, part: "key" | "secret") => `${userId}:${EX}:${part}`;

/** Test seam: the BingX client is built from the decrypted credentials. */
export const deps = { client: (apiKey: string, secret: string): BingxClient => createBingxClient({ apiKey, secret }) };

type Row = NonNullable<Awaited<ReturnType<typeof repo.find>>>;
/** All the web ever sees of a connection. Never the key, never the secret. */
const view = (r: Row) => ({
  exchange: r.exchange,
  keyLast4: r.keyLast4,
  status: r.status,
  lastSyncedAt: r.lastSyncedAt?.toISOString() ?? null,
  lastError: r.lastError,
  createdAt: r.createdAt.toISOString(),
});

/** A BingX failure as a member-facing sentence. BingX messages never carry our key or secret. */
function explain(e: unknown): string {
  if (!(e instanceof BingxError)) return "Could not reach BingX. Try again in a minute.";
  if (e.code === 100413) return "BingX does not recognise this API key. Check you copied all of it, or make a new one.";
  if (e.code === 100001) return "BingX rejected the signature. Check the secret key is pasted in full.";
  if (e.code === 100419) return "This key has an IP whitelist that does not include our server. Add our server IP, or remove the whitelist.";
  if (e.code === 100410 || e.code === 429) return "BingX is rate limiting us. Try again in a few minutes.";
  return `BingX said: ${e.message}`;
}

const syncing = new Set<string>();

export const exchangeService = {
  list: async (userId: string) => (await repo.list(userId)).map(view),

  connect: async (userId: string, apiKey: string, apiSecret: string) => {
    // Fail closed before touching BingX: no encryption key, no connection.
    const enc = { key: encrypt(apiKey, aad(userId, "key")), secret: encrypt(apiSecret, aad(userId, "secret")) };
    let perms: unknown;
    try {
      perms = await deps.client(apiKey, apiSecret).get(PATHS.permissions);
    } catch (e) {
      throw new AppError(explain(e), 400);
    }
    const verdict = checkPermissions(perms);
    if (!verdict.ok) throw new AppError(verdict.message, 400);
    const row = await repo.upsert(userId, EX, {
      keyLast4: apiKey.slice(-4),
      apiKeyEnc: enc.key,
      apiSecretEnc: enc.secret,
      status: "active",
      lastSyncedAt: null,
      lastError: null,
    });
    logger.info({ userId, exchange: EX }, "exchange connected");
    return view(row);
  },

  disconnect: async (userId: string) => {
    const { count } = await repo.remove(userId, EX);
    if (!count) throw new NotFoundError("No BingX connection");
  },

  /** Pull closed trades since the last sync (or a year back) and upsert them. */
  sync: async (userId: string, now = Date.now()) => {
    const row = await repo.find(userId, EX);
    if (!row) throw new NotFoundError("No BingX connection");
    if (syncing.has(userId)) throw new AppError("A sync is already running", 409);
    syncing.add(userId);
    try {
      const c = deps.client(decrypt(row.apiKeyEnc, aad(userId, "key")), decrypt(row.apiSecretEnc, aad(userId, "secret")));
      const floor = now - MAX_LOOKBACK;
      const last = row.lastSyncedAt?.getTime() ?? null;
      // Incremental: fills a day before the last sync find the symbols that moved; their positions are re-read over the
      // last 90 days so a position opened before the last sync and closed after it is still caught. Spot round trips
      // need their opening buys, so spot always reads the full year. Upserts make the overlap free.
      const trades = await fetchClosedTrades(c, {
        fillsFrom: last === null ? floor : Math.max(floor, last - DAY),
        positionsFrom: last === null ? floor : Math.max(floor, last - 90 * DAY),
        spotFrom: floor,
        to: now,
      });
      const known = await repo.knownIds(userId, EX, trades.map((t) => t.externalId));
      for (const t of trades) await repo.upsertTrade(userId, EX, { ...t, setup: "other", timeframe: "other", status: "closed", stop: null, riskPct: null });
      const synced = await repo.update(row.id, { status: "active", lastSyncedAt: new Date(now), lastError: null });
      const added = trades.filter((t) => !known.has(t.externalId)).length;
      logger.info({ userId, exchange: EX, seen: trades.length, added }, "exchange synced");
      return { connection: view(synced), added, updated: trades.length - added };
    } catch (e) {
      if (e instanceof AppError) throw e;
      const message = explain(e);
      await repo.update(row.id, { status: "error", lastError: message });
      logger.warn({ userId, exchange: EX, code: e instanceof BingxError ? e.code : undefined }, "exchange sync failed");
      throw new AppError(message, 502);
    } finally {
      syncing.delete(userId);
    }
  },

  /** Exness: closed positions from an uploaded MT5 history report. Re-uploading the same or a longer report is safe. */
  importExness: async (userId: string, file: Buffer) => {
    let trades;
    try {
      trades = parseReport(decodeReport(file));
    } catch (e) {
      throw new AppError(e instanceof ReportError ? e.message : "Could not read this report.", 400);
    }
    if (!trades.length) throw new AppError("The report has no closed positions. Pick a longer period in MT5 before you export.", 400);
    const s = await journalRepository.getSettings(userId);
    const equity = s ? Number(s.equity) : 10000;
    const known = await repo.knownIds(userId, "exness", trades.map((t) => t.externalId));
    for (const { stop, rawSymbol, ...t } of trades) {
      const riskPct = stop === null ? null : exnessRiskPct(rawSymbol, t.size, t.entry, stop, equity);
      await repo.upsertTrade(userId, "exness", { ...t, setup: "other", timeframe: "other", status: "closed", stop, riskPct });
    }
    const added = trades.filter((t) => !known.has(t.externalId)).length;
    logger.info({ userId, exchange: "exness", seen: trades.length, added }, "exness report imported");
    return { added, updated: trades.length - added };
  },

  /** Worker entry: every connection not synced in the last 6 hours, one at a time. */
  syncDue: async (now = Date.now()) => {
    const due = await repo.due(EX, new Date(now - 6 * 3_600_000 + 10 * 60_000));
    let ok = 0;
    for (const { userId } of due) {
      try {
        await exchangeService.sync(userId);
        ok++;
      } catch {
        /* recorded on the row */
      }
    }
    logger.info({ due: due.length, ok }, "exchange sync-due done");
    return { due: due.length, ok };
  },
};
