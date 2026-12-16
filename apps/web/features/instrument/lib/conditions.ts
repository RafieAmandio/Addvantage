import type { CalendarEvent } from "@/features/calendar/types";

export type Level = "clear" | "caution" | "wait";
export interface Check {
  key: "event" | "range" | "momentum";
  label: string;
  level: Level;
  detail: string;
}

const H = 3_600_000;
const RANK: Record<Level, number> = { clear: 0, caution: 1, wait: 2 };
export const HEADLINE: Record<Level, string> = { clear: "Conditions clear", caution: "Trade smaller", wait: "Stand aside" };

const inText = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
};
const name = (e: CalendarEvent) => e.title.split(" — ").pop() ?? e.title;

/**
 * Plain read of trading conditions on one pair. It says whether now is a sensible time to act,
 * never which way to trade: none of these rules has shown a directional edge in testing.
 */
export function readConditions(input: {
  now: number;
  /** Upcoming medium/high events for the pair's legs, any order. */
  events: CalendarEvent[];
  usedPct: number | null;
  rsi1d: number | null;
}): { level: Level; checks: Check[] } {
  const { now, events, usedPct, rsi1d } = input;
  const next = events
    .filter((e) => e.impact !== "low" && Date.parse(e.ts) > now)
    .sort((a, b) => a.ts.localeCompare(b.ts));
  const high = next.find((e) => e.impact === "high");
  const firstMed = next[0];

  let event: Check;
  if (high && Date.parse(high.ts) - now <= 4 * H)
    event = { key: "event", label: "Event risk", level: "wait", detail: `${name(high)} in ${inText(Date.parse(high.ts) - now)}` };
  else if (high && Date.parse(high.ts) - now <= 24 * H)
    event = { key: "event", label: "Event risk", level: "caution", detail: `${name(high)} in ${inText(Date.parse(high.ts) - now)}` };
  else if (firstMed && Date.parse(firstMed.ts) - now <= 2 * H)
    event = { key: "event", label: "Event risk", level: "caution", detail: `${name(firstMed)} in ${inText(Date.parse(firstMed.ts) - now)}` };
  else event = { key: "event", label: "Event risk", level: "clear", detail: "No high-impact release in 24h" };

  const range: Check =
    usedPct === null
      ? { key: "range", label: "Range", level: "caution", detail: "No ATR read" }
      : usedPct >= 100
        ? { key: "range", label: "Range", level: "wait", detail: `${Math.round(usedPct)}% of daily ATR used` }
        : usedPct >= 70
          ? { key: "range", label: "Range", level: "caution", detail: `${Math.round(usedPct)}% of daily ATR used` }
          : { key: "range", label: "Range", level: "clear", detail: `${Math.round(usedPct)}% of daily ATR used` };

  const momentum: Check =
    rsi1d === null
      ? { key: "momentum", label: "Daily RSI", level: "caution", detail: "No RSI read" }
      : rsi1d >= 70 || rsi1d <= 30
        ? { key: "momentum", label: "Daily RSI", level: "caution", detail: `${rsi1d.toFixed(1)}, ${rsi1d >= 70 ? "overbought" : "oversold"}` }
        : { key: "momentum", label: "Daily RSI", level: "clear", detail: `${rsi1d.toFixed(1)}, not stretched` };

  const checks = [event, range, momentum];
  const level = checks.reduce<Level>((w, c) => (RANK[c.level] > RANK[w] ? c.level : w), "clear");
  return { level, checks };
}

/** Pair move from the open of the release hour to the close one hour later, in % (null without bars). */
export function reactionPct(hourly: { time: string; open: number; close: number }[], ts: string): number | null {
  const t = Date.parse(ts);
  const i = hourly.findIndex((b) => Date.parse(b.time) <= t && t < Date.parse(b.time) + H);
  const a = hourly[i];
  const b = hourly[i + 1];
  if (!a || !b) return null;
  return ((b.close - a.open) / a.open) * 100;
}

/** Sign of actual vs forecast from strings like "3.6%", "-0.1%", "245K". Null if either won't parse. */
export function surprise(actual?: string, forecast?: string): -1 | 0 | 1 | null {
  const n = (s?: string) => {
    const m = (s ?? "").replace(/,/g, "").match(/-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  };
  const a = n(actual);
  const f = n(forecast);
  if (a === null || f === null) return null;
  return a > f ? 1 : a < f ? -1 : 0;
}

const INDEX_CCY: Record<string, string> = { SPX: "USD", NDX: "USD", DJI: "USD", DXY: "USD", DAX: "EUR", STOXX50E: "EUR", FCHI: "EUR", FTSE: "GBP" };
const REGION_CCY: Partial<Record<string, string>> = { US: "USD", EU: "EUR", UK: "GBP", JP: "JPY", CN: "CNY", ID: "IDR" };

/** Currencies whose data moves this instrument: both FX legs, USD for commodities, home currency for indices. */
export function pairCurrencies(symbol: string, group?: string): string[] {
  const s = symbol.replace("/", "").toUpperCase();
  if (INDEX_CCY[s]) return [INDEX_CCY[s]];
  if (group === "commodity" || s === "HG1") return s.endsWith("EUR") ? ["EUR", "USD"] : ["USD"];
  return [s.slice(0, 3), s.slice(-3)];
}

/** Events for those currencies. Titles read "USD — CPI m/m"; the region is the fallback. */
export const eventsFor = (events: CalendarEvent[], ccys: string[]) =>
  events.filter((e) => e.impact !== "low" && (ccys.includes(e.title.split(" — ")[0] ?? "") || ccys.includes(REGION_CCY[e.region] ?? "")));
