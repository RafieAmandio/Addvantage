import { plainSymbol } from "@tradevantage/shared/exness";
import type { Imported } from "./bingx.import.js";

export { contractSize, exnessRiskPct, plainSymbol } from "@tradevantage/shared/exness";

/**
 * Exness has no client API for trade history. Members export the MT5 "Trade History Report" (History tab,
 * right click, Report, HTML) and upload it. We read the Positions section: one row per closed position,
 * with its stop loss, so the over-2% check works on day one.
 */

export interface ExnessTrade extends Imported {
  /** Stop loss as set on the position, null when none was set (MT5 prints 0 or blank). */
  stop: number | null;
  /** Symbol as MT5 prints it, suffix kept (EURUSDc = cent account). */
  rawSymbol: string;
}

/** MT5 saves reports as UTF-16 LE with a BOM; older builds and the web terminal use UTF-8. */
export function decodeReport(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString("utf16le");
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(2)).swap16().toString("utf16le");
  // No BOM but every other byte is zero: UTF-16 LE without the mark.
  if (buf.length > 16 && buf[1] === 0 && buf[3] === 0) return buf.toString("utf16le");
  return buf.toString("utf8");
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'" };
const text = (html: string) =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&(\w+|#\d+);/g, (m, e: string) => ENT[e] ?? m)
    .replace(/\s+/g, " ")
    .trim();

/** Visible cells of one <tr>. Hidden cells (MT5 hides comments with class="hidden") are dropped. */
function cells(tr: string): string[] {
  const out: string[] = [];
  for (const m of tr.matchAll(/<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    if (/class\s*=\s*["']?[^"'>]*\bhidden\b/i.test(m[2]!)) continue;
    out.push(text(m[3]!));
  }
  return out;
}

/** "1 234.56" or "1,234.56" or "-0.5" -> number. Blank -> null. */
function num(s: string | undefined): number | null {
  if (s === undefined) return null;
  const t = s.replace(/[\s,]/g, "");
  if (t === "" || t === "-") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/** MT5 prints server time "2026.12.01 09:30:15". Exness servers run on UTC. */
function time(s: string | undefined): Date | null {
  const m = s?.match(/^(\d{4})\.(\d{2})\.(\d{2})(?: (\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) return null;
  return new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)));
}


export class ReportError extends Error {}

/** Closed positions from an MT5 Trade History Report. Throws ReportError with a member-facing sentence. */
export function parseReport(html: string): ExnessTrade[] {
  if (!/<tr/i.test(html)) throw new ReportError("This file is not an MT5 HTML report. In MT5 open History, right click, Report, HTML.");
  let section = "";
  let cols: string[] | null = null;
  const out: ExnessTrade[] = [];
  for (const m of html.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)) {
    const c = cells(m[0]);
    if (c.length === 1 || (c.length > 0 && c.every((x, i) => i === 0 || x === ""))) {
      // Section titles are one-cell rows ("Positions", "Orders", "Deals"); blank spacer rows change nothing.
      if (c[0]) {
        section = c[0].toLowerCase();
        cols = null;
      }
      continue;
    }
    if (section !== "positions") continue;
    if (!cols) {
      if (c.includes("Symbol") && c.includes("Position")) cols = c;
      continue;
    }
    const at = (name: string, nth = 0) => {
      let seen = -1;
      for (let i = 0; i < cols!.length; i++) if (cols![i] === name && ++seen === nth) return c[i];
      return undefined;
    };
    const type = at("Type")?.toLowerCase();
    if (type !== "buy" && type !== "sell") continue;
    const id = at("Position");
    const openedAt = time(at("Time", 0));
    const closedAt = time(at("Time", 1));
    const entry = num(at("Price", 0));
    const exit = num(at("Price", 1));
    const size = num(at("Volume")?.split("/")[0]);
    const symbol = at("Symbol");
    if (!id || !symbol || !openedAt || !closedAt || entry === null || exit === null || size === null) continue;
    const commission = num(at("Commission")) ?? 0;
    const swap = num(at("Swap")) ?? 0;
    const profit = num(at("Profit")) ?? 0;
    const sl = num(at("S / L"));
    const stop = sl && (type === "buy" ? sl < entry : sl > entry) ? sl : null;
    out.push({
      externalId: id,
      symbol: plainSymbol(symbol),
      side: type,
      entry,
      exit,
      size,
      pnl: Number((profit + commission + swap).toFixed(8)),
      fees: Number((-(commission + swap)).toFixed(8)),
      openedAt,
      closedAt,
      stop,
      rawSymbol: symbol,
    });
  }
  if (!out.length && !html.match(/positions/i)) throw new ReportError("No Positions table in this file. Export the History report from MT5, not a single chart or the Exness statement email.");
  return out;
}
