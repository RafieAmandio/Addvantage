"use client";

import { API_BASE, apiDelete, apiGet, apiPost, apiPut, getAccessToken } from "@/lib/api/client";
import { isMockMode } from "@/lib/config/public";
import { isImported, riskFor, type Trade, type TraderSettings } from "./lib/journal";
import { bingxDemoTrades, exnessDemoTrades, seedDemoTrades } from "./demo";

/** One market picked in the morning scan, with the trader's answers to the prep questions. */
export interface PlanPick {
  symbol: string;
  answers: Record<string, boolean | null>;
  /** 1 to 5: how clear the read is. */
  clarity: number;
  note: string;
}

export interface DailyPlan {
  /** YYYY-MM-DD, the trader's WIB date. */
  date: string;
  picks: PlanPick[];
  updatedAt: string;
}

export type TradeInput = Omit<Trade, "id" | "createdAt" | "updatedAt">;

export const DEFAULT_SETTINGS: TraderSettings = { equity: 10000, currency: "USD", riskTier: 1.5 };

// Mock mode keeps everything in this browser, like the watchlist does.
const K = { trades: "tv-journal-trades", settings: "tv-journal-settings", plans: "tv-journal-plans", bingx: "tv-journal-bingx" };
function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private window: state lives for this page only */
  }
}

// Demo: an empty journal gets a seeded history once per page load.
let seeding: Promise<Trade[]> | null = null;
function demoTrades(): Promise<Trade[]> {
  const t = read<Trade[]>(K.trades, []);
  if (t.length) return Promise.resolve(t);
  seeding ??= seedDemoTrades().then((xs) => {
    if (xs.length) write(K.trades, xs);
    return xs;
  });
  return seeding;
}

/** Demo only: drop the journal and seed a fresh history. */
export async function resetDemoJournal(): Promise<void> {
  Object.values(K).forEach((k) => localStorage.removeItem(k));
  seeding = null;
  await demoTrades();
}

export async function listTrades(): Promise<Trade[]> {
  if (isMockMode()) return demoTrades();
  return apiGet<Trade[]>("/journal/trades");
}

export async function saveTrade(input: TradeInput, id?: string): Promise<Trade> {
  if (isMockMode()) {
    const all = read<Trade[]>(K.trades, []);
    const now = new Date().toISOString();
    const prev = id ? all.find((t) => t.id === id) : undefined;
    const t: Trade = prev && isImported(prev) ? editImported(prev, input) : { ...input, id: id ?? crypto.randomUUID(), createdAt: prev?.createdAt ?? now, updatedAt: now };
    write(K.trades, prev ? all.map((x) => (x.id === id ? t : x)) : [t, ...all]);
    return t;
  }
  return id ? apiPut<Trade>(`/journal/trades/${id}`, input) : apiPost<Trade>("/journal/trades", input);
}

/** The member's part of an imported trade, kept the way the API keeps it: exchange fields stay, risk follows the stop. */
const MEMBER_FIELDS = ["setup", "timeframe", "stop", "target", "followedPlan", "mistakes", "notes", "screenshotUrl"] as const;
function editImported(prev: Trade, input: Partial<TradeInput>): Trade {
  const t: Trade = { ...prev, updatedAt: new Date().toISOString() };
  for (const k of MEMBER_FIELDS) if (input[k] !== undefined) Object.assign(t, { [k]: input[k] });
  if (t.stop !== null && t.stop !== prev.stop) {
    if (t.side === "buy" ? t.stop >= t.entry : t.stop <= t.entry) throw new Error(`A ${t.side} needs the stop ${t.side === "buy" ? "under" : "over"} the entry.`);
    t.riskPct = riskFor(t, t.stop, read(K.settings, DEFAULT_SETTINGS).equity);
  }
  return t;
}

/** Add or change the stop on an imported trade (and anything else the member owns on it). */
export async function editImportedTrade(t: Trade, patch: Partial<TradeInput>): Promise<Trade> {
  if (isMockMode()) {
    const all = read<Trade[]>(K.trades, []);
    const next = editImported(t, patch);
    write(K.trades, all.map((x) => (x.id === t.id ? next : x)));
    return next;
  }
  return apiPut<Trade>(`/journal/trades/${t.id}`, patch);
}

export async function deleteTrade(id: string): Promise<void> {
  if (isMockMode()) return write(K.trades, read<Trade[]>(K.trades, []).filter((t) => t.id !== id));
  return apiDelete(`/journal/trades/${id}`);
}

export async function getSettings(): Promise<TraderSettings> {
  if (isMockMode()) return read(K.settings, DEFAULT_SETTINGS);
  return apiGet<TraderSettings>("/journal/settings").catch(() => DEFAULT_SETTINGS);
}

export async function saveSettings(s: TraderSettings): Promise<TraderSettings> {
  if (isMockMode()) {
    write(K.settings, s);
    return s;
  }
  return apiPut<TraderSettings>("/journal/settings", s);
}

/** The morning plan for a WIB date (YYYY-MM-DD), or null if none saved. */
export async function getPlan(date: string): Promise<DailyPlan | null> {
  if (isMockMode()) return read<Record<string, DailyPlan>>(K.plans, {})[date] ?? null;
  return apiGet<DailyPlan | null>(`/journal/plan?date=${encodeURIComponent(date)}`);
}

export async function savePlan(date: string, picks: PlanPick[]): Promise<DailyPlan> {
  if (isMockMode()) {
    const plan = { date, picks, updatedAt: new Date().toISOString() };
    write(K.plans, { ...read<Record<string, DailyPlan>>(K.plans, {}), [date]: plan });
    return plan;
  }
  return apiPut<DailyPlan>("/journal/plan", { date, picks });
}

// ── Exchange connections ────────────────────────────────────────────

/** What the web ever sees of a connection: never the key, never the secret. */
export interface Connection {
  exchange: "bingx";
  keyLast4: string;
  status: "active" | "error";
  lastSyncedAt: string | null;
  lastError: string | null;
  createdAt: string;
}

export interface SyncResult {
  connection: Connection;
  added: number;
  updated: number;
}

/** Like apiPost, but keeps the API's message so a refused key says why. */
async function call<T>(method: "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => null)) as { data?: T; message?: string; errors?: string[] } | null;
  if (json?.errors?.length) throw new Error("That does not look like a BingX key. Paste the whole API key and secret key, letters and digits only.");
  if (!res.ok) throw new Error(res.status === 500 || !json?.message ? "Something went wrong. Try again." : json.message);
  return json?.data as T;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DEMO_KEY = /^[A-Za-z0-9]{16,256}$/;

export async function listConnections(): Promise<Connection[]> {
  if (isMockMode()) {
    const c = read<Connection | null>(K.bingx, null);
    return c ? [c] : [];
  }
  return apiGet<Connection[]>("/exchanges");
}

export async function connectBingx(apiKey: string, apiSecret: string): Promise<Connection> {
  if (isMockMode()) {
    await pause(700);
    if (!DEMO_KEY.test(apiKey.trim()) || !DEMO_KEY.test(apiSecret.trim())) throw new Error("That does not look like a BingX key. Paste the whole API key and secret key, letters and digits only.");
    // Demo: a key with "trade" in it plays a key that has trading switched on.
    if (/trade/i.test(apiKey + apiSecret)) throw new Error("This key has spot trading, futures trading permission. Delete it on BingX and make a new key with Read only, no trading, no withdrawals.");
    const c: Connection = { exchange: "bingx", keyLast4: apiKey.trim().slice(-4), status: "active", lastSyncedAt: null, lastError: null, createdAt: new Date().toISOString() };
    write(K.bingx, c);
    return c;
  }
  return call<Connection>("POST", "/exchanges/bingx", { apiKey: apiKey.trim(), apiSecret: apiSecret.trim() });
}

export async function disconnectBingx(): Promise<void> {
  if (isMockMode()) return localStorage.removeItem(K.bingx);
  await call("DELETE", "/exchanges/bingx");
}

export async function syncBingx(): Promise<SyncResult> {
  if (isMockMode()) {
    await pause(1200);
    const c = read<Connection | null>(K.bingx, null);
    if (!c) throw new Error("Connect BingX first.");
    const all = await demoTrades();
    const mine = new Map(all.filter(isImported).map((t) => [t.externalId, t]));
    const fresh = bingxDemoTrades(read(K.settings, DEFAULT_SETTINGS).equity);
    // Re-sync: exchange fields refresh, the member's stop, setup, notes and tags stay.
    const merged = fresh.map((t) => {
      const m = mine.get(t.externalId);
      return m ? { ...m, entry: t.entry, exit: t.exit, size: t.size, pnl: t.pnl, fees: t.fees, openedAt: t.openedAt, closedAt: t.closedAt } : t;
    });
    const ids = new Set(merged.map((t) => t.externalId));
    write(K.trades, [...all.filter((t) => !isImported(t) || !ids.has(t.externalId)), ...merged]);
    const next = { ...c, status: "active" as const, lastSyncedAt: new Date().toISOString(), lastError: null };
    write(K.bingx, next);
    const added = merged.filter((t) => !mine.has(t.externalId)).length;
    return { connection: next, added, updated: merged.length - added };
  }
  return call<SyncResult>("POST", "/exchanges/bingx/sync");
}


export interface ImportResult {
  added: number;
  updated: number;
}

/** Exness: upload the MT5 history report. Re-uploading a longer report adds the new trades and keeps your notes. */
export async function importExness(file: File): Promise<ImportResult> {
  if (isMockMode()) {
    await pause(900);
    if (!/\.html?$/i.test(file.name)) throw new Error("This file is not an MT5 HTML report. In MT5 open History, right click, Report, HTML.");
    const all = await demoTrades();
    const have = new Set(all.filter((t) => t.source === "exness").map((t) => t.externalId));
    const fresh = exnessDemoTrades(read(K.settings, DEFAULT_SETTINGS).equity).filter((t) => !have.has(t.externalId));
    write(K.trades, [...all, ...fresh]);
    return { added: fresh.length, updated: have.size };
  }
  const form = new FormData();
  form.append("report", file);
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/exchanges/exness/import`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
  const json = (await res.json().catch(() => null)) as { data?: ImportResult; message?: string } | null;
  if (!res.ok) throw new Error(res.status === 413 ? "The report is over 10 MB. Export a shorter period." : res.status === 500 || !json?.message ? "Something went wrong. Try again." : json.message);
  return json!.data!;
}
