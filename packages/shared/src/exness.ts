/** Exness symbol and risk rules, shared by the API import and the journal's live risk preview. */

/** Exness adds an account-type suffix: XAUUSDm, EURUSDc, BTCUSDz. The journal stores the plain symbol. */
export const plainSymbol = (s: string) => s.replace(/[a-z_.]+$/, "").toUpperCase();

// ── Risk ───────────────────────────────────────────────────────────

const FX = new Set(["USD", "EUR", "GBP", "JPY", "AUD", "NZD", "CAD", "CHF", "SGD", "HKD", "NOK", "SEK", "ZAR", "MXN", "TRY", "PLN", "CNH"]);

/** Units in one lot on Exness, by symbol. Null when we do not know it, so the risk stays unknown, never zero. */
export function contractSize(symbol: string): number | null {
  const s = plainSymbol(symbol);
  if (s.length === 6 && FX.has(s.slice(0, 3)) && FX.has(s.slice(3))) return 100_000;
  if (s.startsWith("XAU")) return 100;
  if (s.startsWith("XAG")) return 5_000;
  if (/^(BTC|ETH|LTC|XRP|SOL|BCH|ADA|DOGE|BNB|DOT|LINK)USD$/.test(s)) return 1;
  // ponytail: indices, oil and stocks vary by product; add them when members trade them.
  return null;
}

/**
 * Money at risk as a share of equity, in %, for a USD account: lots x units x |entry - stop|, turned into USD.
 * USD quote: as is. USD base (USDJPY): divide by the stop price. Crosses (EURGBP) and cent accounts: null.
 */
export function exnessRiskPct(rawSymbol: string, lots: number, entry: number, stop: number, equity: number | null): number | null {
  if (!equity || !(equity > 0) || /c$/.test(rawSymbol)) return null; // ponytail: cent accounts count in US cents
  const units = contractSize(rawSymbol);
  if (!units) return null;
  const s = plainSymbol(rawSymbol);
  const quoteMove = lots * units * Math.abs(entry - stop);
  const usd = s.endsWith("USD") ? quoteMove : s.startsWith("USD") ? quoteMove / stop : null;
  if (usd === null) return null;
  return Number(((usd / equity) * 100).toFixed(4));
}
