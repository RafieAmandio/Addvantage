/** Shape of the Bitcoin cycle snapshot built by apps/worker/src/btc/build.ts (only what the page reads). */
export type Pt = { date: string; v: number | null };
export type Tri = boolean | null;

export interface Zone { key: string; name: string; lo: number; hi: number; share: number; from: number; to: number; current: boolean }
export interface Line { key: "longRun" | "cycle" | "money" | "macro" | "timing"; score: number | null; word: string; change7: number | null; change30: number | null; weekly8: (number | null)[]; pillars?: Record<string, number | null>; ranks?: Record<string, number | null>; dirs?: Record<string, number | null>; dir?: Record<string, number>; coverage?: number; funding?: number | null; options?: number | null }
export interface EvRow { key: string; layer: "macro" | "cycle" | "onchain" | "positioning"; label: string; value: number | null; raw: number | null; weighted: number | null; weight: number; hidden?: boolean }

export interface BtcSnapshot {
  dataDay: string;
  builtAt: string;
  syncedAt?: string;
  credit: string;
  sources: { name: string; lastDay: string | null; required: boolean; late: boolean }[];
  errors: string[];
  sourcesCurrent: boolean;
  price: { close: number; spot: number | null; closes30: Pt[] };
  posture: {
    word: string; raw: string; since: string; days: number; order: string[]; summary: string; stagedPass: boolean; deepArmed: boolean;
    routes: Record<"staged" | "recoveryBuy" | "stagedSell" | "topSell", Record<string, Tri>>;
    budget: { buy: { weekly: number; zones: number; recovery: number; tranches: number }; sell: { early: number; zones: number; breakdown: number } };
    zones: Zone[];
    history: { date: string; word: string }[];
  };
  stage: string;
  levels: Record<string, number | null>;
  drawdown: { high: number; highDate: string; low: number; lowDate: string; depthPct: number; fromHighPct: number; daysSinceHigh: number; daysSinceLow: number };
  underRpStreak: number;
  clocks: { fromHigh: number; from2022Low: number; halvingDay: number; avgBear: number; lowWindow: [number, number] };
  cwRisk: { score: number | null; band: "buy" | "hold" | "sell" | null; bandSince: string | null; parts: Record<string, number | null>; pricePillar: number | null; onchainPillar: number | null; weeklyRsi: number | null; dist200w: number | null; sma1400: number | null; last30: Pt[]; weekly: Pt[] };
  checks: Record<string, { pass: Tri; detail: string }>;
  checksPassed: number;
  recoveryBar: { met: boolean; parts: Record<string, Tri> };
  warnings: Record<string, { active: Tri; detail: string }>;
  warningsActive: number;
  warningsUnknown: number;
  lth: { supply: number | null; delta30: number | null; sopr7: number | null; phase: string | null; lossChangePct: number | null; loss30: number | null; lossPrior: number | null; lossMedian: number | null };
  etf: null | { avg7: number; sum7: number; sum30: number; sessions7: number; activityPct: number | null; outStreak: number; daily: { date: string; net: number }[] };
  proximity: { score: number; points: number; parts: Record<string, { value: number | null; pts: number; max: number }>; history: { date: string; v: number }[]; crashLows: { label: string; date: string; score: number | null }[] };
  deep: { level: string; met: number; rows: { key: string; value: number | null; line: number; met: boolean; levelPrice: number | null }[] };
  top: { rows: { key: string; value: number | null; adaptive: number; extreme: number; classic: number; firedAdaptive: boolean; firedExtreme: boolean }[]; maStack: number; exhaustion: boolean; fired: number; of: number; stage: string };
  trend: { word: string };
  phase: { votes: Record<string, number>; phase: string; share: number };
  scorecard: { lines: Line[]; longRunDetail: { diffCh: number | null; hashrateBelowRecord: number | null } };
  evidence: { total: number; label: string; agreePct: number; agreeLeads: boolean; corr: number | null; halvingPhase: string; layers: Record<string, number>; rows: EvRow[]; coverage: number; families: { key: string; group: string; dir: number | null }[]; helping: number; hurting: number; strength: number };
  thermometer: { score: number | null; zone: string | null; parts: Record<string, { value: number | null; heat: number | null; weight: number }> };
  nextTest: { level: string; price: number; odds: number | null; range7d: [number, number] };
  macro: { m2yoy: number | null; fed4w: number | null; realYield: number | null; realYield30: number | null; netLiq: number | null; netLiq30: number | null; dxy: number | null; dxy3m: number | null; curve: number | null; hy: number | null; vix: number | null; sofrIorb: number | null; rrp: number | null; line: { ranks: Record<string, number | null>; dir: Record<string, number> } };
  positioning: { options: null | { putCall: number; dvol: number; frontIv: number; backIv: number; skew25d1w: number | null }; funding: null | { avg7d: number; today: number; byVenue: Record<string, number> }; oiUsd: number | null; usPremium: number | null; fundingDaily: Pt[]; oiDaily: Pt[]; skewDaily: Pt[] };
  stablecoins: null | { total: number; change30d: number; series: Pt[] };
  priceWatch: { weeklyClose: number | null; sma20w: number; ema21w: number; sma50w: number };
  levelsHistory: { date: string; close: number | null; realized: number | null; sth: number | null; lth: number | null; tmm: number | null; cvdd: number | null; sma200w: number | null }[];
}
