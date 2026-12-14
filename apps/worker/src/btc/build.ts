import type { Fetched } from "./sources";
import {
  buildCtx, confirmBands, cwRisk, cycleWord, evidence, longRun, macroLine, macroReads, moneyLine, nextTest, phaseVotes,
  posture, proximityAt, r, readDay, thermometer, timingLine, POSTURES, type Posture,
} from "./engine";

type Obs = { date: string; v: number };

/** Daily values that have no free history are kept in the snapshot and carried forward. */
export interface Store {
  funding: Obs[];
  skew: Obs[];
  oi: Obs[];
  lines: { date: string; timing: number | null }[];
  /** ETF daily net inflow, USD. SoSoValue only serves about a month, so history lives here. */
  etf: Obs[];
}

const mergeObs = (old: Obs[], add: Obs[], keep = 800) => {
  const m = new Map(old.map((x) => [x.date, x.v]));
  for (const x of add) m.set(x.date, x.v);
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-keep).map(([date, v]) => ({ date, v }));
};

// Crash lows shown under the Home proximity chart.
const CRASH_LOWS = [
  { label: "Jan 2015", date: "2015-01-14" },
  { label: "Dec 2018", date: "2018-12-15" },
  { label: "Mar 2020", date: "2020-03-12" },
  { label: "Nov 2022", date: "2022-11-21" },
];

export function buildSnapshot(f: Fetched, prevStore?: Partial<Store>) {
  // Data day: last finished day with a close and the core Bitview inputs.
  const core = ["close", "realized_price", "sth_realized_price", "true_market_mean", "mvrv_z", "puell_multiple"];
  let last = f.daily.dates.length - 1;
  while (last > 0 && core.some((k) => f.daily.s[k]![last] == null)) last--;
  const dates = f.daily.dates.slice(0, last + 1);
  const s = Object.fromEntries(Object.entries(f.daily.s).map(([k, col]) => [k, col.slice(0, last + 1)]));
  const fx: Fetched = { ...f, daily: { dates, s } };
  const dataDay = dates[last]!;

  const store: Store = {
    funding: mergeObs(prevStore?.funding ?? [], f.live.fundingDaily ?? []),
    skew: mergeObs(prevStore?.skew ?? [], f.live.options?.skew25d1w != null ? [{ date: dataDay, v: f.live.options.skew25d1w }] : []),
    oi: mergeObs(prevStore?.oi ?? [], f.live.oiDaily ?? []),
    lines: prevStore?.lines ?? [],
    etf: mergeObs(prevStore?.etf ?? [], (f.etf?.daily ?? []).map((d) => ({ date: d.date, v: d.net })), 2000),
  };
  fx.etf = store.etf.length ? { daily: store.etf.map((x) => ({ date: x.date, net: x.v })) } : null;
  const c = buildCtx(fx, { funding: store.funding, skew: store.skew, oi: store.oi });
  const t = last;

  // CW Risk every day from 2013 (band confirmation needs the run of closes).
  const startRisk = c.idx.get("2013-01-01")!;
  const riskSeries: { date: string; score: number | null }[] = [];
  for (let k = startRisk; k <= t; k++) riskSeries.push({ date: c.dates[k]!, score: cwRisk(c, k).score });
  const bands = confirmBands(riskSeries);
  const bandAt = new Map(bands.map((b) => [b.date, b]));

  // Sources: Bitview, price, FRED, Yahoo, Deribit, funding. Late after 28h past the data day close.
  const ageH = (day: string | null) => (day ? (Date.parse(f.fetchedAt) - Date.parse(`${day}T23:59:59Z`)) / 3_600_000 : Infinity);
  const lastOf = (k: string) => { for (let i = f.daily.dates.length - 1; i >= 0; i--) if (f.daily.s[k]![i] != null) return f.daily.dates[i]!; return null; };
  const sources = [
    { name: "Bitcoin close (Binance BTCUSDT)", lastDay: lastOf("close"), required: true },
    { name: "On-chain (Bitview)", lastDay: lastOf("realized_price"), required: true },
    { name: "Exchange balances (CoinMetrics)", lastDay: lastOf("exch_supply"), required: false },
    { name: "Options (Deribit)", lastDay: f.live.options ? dataDay : null, required: false },
    { name: "Funding (Binance, OKX, Bybit)", lastDay: store.funding.at(-1)?.date ?? null, required: false },
    { name: "ETF flows (SoSoValue)", lastDay: fx.etf?.daily.at(-1)?.date ?? null, required: true },
  ].map((x) => ({ ...x, late: x.lastDay ? ageH(x.lastDay) > 28 + (x.name.startsWith("ETF") ? 72 : 0) : true }));
  const sourcesCurrent = sources.filter((x) => x.required).every((x) => !x.late);

  // Daily reads for the last 400 days: posture history, scorecard history.
  const HIST = 400;
  const reads = new Map<number, NonNullable<ReturnType<typeof readDay>>>();
  for (let k = Math.max(startRisk + 30, t - HIST); k <= t; k++) {
    const d = readDay(c, k);
    if (d) reads.set(k, d);
  }
  const d = reads.get(t)!;

  const postureFor = (k: number, current: boolean) => {
    const dk = reads.get(k)!;
    const b = bandAt.get(c.dates[k]!);
    const last5 = riskSeries.slice(Math.max(0, k - startRisk - 4), k - startRisk + 1);
    return posture(dk, {
      // Past days: data was complete apart from ETF flows, so the history reads the plan word on the rest.
      sourcesCurrent: current ? sourcesCurrent : true,
      band: b?.band ?? null,
      risk5Sell: last5.length === 5 && last5.every((x) => (x.score ?? 0) >= 0.6),
      spot: current ? (f.live.spot ?? dk.close) : dk.close,
    });
  };
  // A changed word is reported only after it holds 2 daily reads.
  const raw: { date: string; word: Posture }[] = [];
  for (const k of [...reads.keys()].sort((a, b) => a - b)) raw.push({ date: c.dates[k]!, word: postureFor(k, false).word });
  let shown = raw[0]!.word;
  let since = raw[0]!.date;
  for (let i = 1; i < raw.length; i++) {
    if (raw[i]!.word !== shown && raw[i - 1]!.word === raw[i]!.word) { shown = raw[i]!.word; since = raw[i - 1]!.date; }
  }
  const pNow = postureFor(t, true);
  // A missing required source forces Wait today regardless of the history.
  if (pNow.word !== shown && !sourcesCurrent) { shown = pNow.word; since = dataDay; }

  // Scorecard lines by day.
  const lineAt = (k: number) => {
    const dk = reads.get(k)!;
    const m = macroReads(c, c.dates[k]!);
    return {
      date: c.dates[k]!,
      longRun: longRun(c, k, dk, m).score,
      cycle: dk.cwRisk.score === null ? null : dk.cwRisk.score * 100,
      money: moneyLine(c, k, dk).score,
      macro: macroLine(c, c.dates[k]!, m).score,
    };
  };
  const lineHist = [...reads.keys()].sort((a, b) => a - b).map(lineAt);
  const m = macroReads(c, dataDay);
  const lr = longRun(c, t, d, m);
  const ml = macroLine(c, dataDay, m);
  const mo = moneyLine(c, t, d);
  const tm = timingLine(c);
  store.lines = [...store.lines.filter((x) => x.date !== dataDay), { date: dataDay, timing: tm.score }].slice(-400);
  const timingHist = new Map(store.lines.map((x) => [x.date, x.timing]));

  const lineCard = (key: "longRun" | "cycle" | "money" | "macro" | "timing", score: number | null, word: string, extra: object = {}) => {
    const series = key === "timing" ? lineHist.map((x) => ({ date: x.date, v: timingHist.get(x.date) ?? null })) : lineHist.map((x) => ({ date: x.date, v: x[key] }));
    const at = (daysBack: number) => {
      for (let k = 0; k <= 3; k++) { const p = series[series.length - 1 - daysBack - k]; if (p && p.v != null) return p.v; }
      return null;
    };
    const weekly8 = Array.from({ length: 8 }, (_, i) => at((7 - i) * 7));
    const s7 = at(7);
    const s30 = at(30);
    return { key, score: score === null ? null : Math.round(score), word, change7: score !== null && s7 !== null ? Math.round(score) - Math.round(s7) : null, change30: score !== null && s30 !== null ? Math.round(score) - Math.round(s30) : null, weekly8: weekly8.map((x) => (x === null ? null : Math.round(x))), ...extra };
  };
  const cycleScore = d.cwRisk.score === null ? null : d.cwRisk.score * 100;
  const lines = [
    lineCard("longRun", lr.score, lr.word, { pillars: lr.pillars, inputs: lr.inputs, coverage: lr.coverage }),
    lineCard("cycle", cycleScore, cycleWord(d)),
    lineCard("money", mo.score, mo.word, { dirs: mo.dirs }),
    lineCard("macro", ml.score, ml.word, { ranks: ml.ranks, dir: ml.dir }),
    lineCard("timing", tm.score, tm.word, { funding: tm.funding, options: tm.options }),
  ];

  // Bottom proximity every day since 2014, sampled to every 3rd day for the chart plus the crash lows.
  const proxHist: { date: string; v: number }[] = [];
  for (let k = c.idx.get("2014-01-01")!; k <= t; k += 3) { const x = proximityAt(c, k); if (x !== null) proxHist.push({ date: c.dates[k]!, v: x }); }
  const crashLows = CRASH_LOWS.map((x) => ({ ...x, score: proximityAt(c, c.idx.get(x.date)!) }));

  const close = d.close;
  const lvlStart = Math.max(0, t - 4 * 365);
  const levelsHistory = [];
  for (let k = lvlStart; k <= t; k++) {
    const g = (n: string) => r(c.s[n]![k], 2);
    levelsHistory.push({ date: c.dates[k]!, close: r(c.s.close![k], 2), realized: g("realized_price"), sth: g("sth_realized_price"), lth: g("lth_realized_price"), tmm: g("true_market_mean"), cvdd: g("cvdd"), sma200w: r(c.sma1400[k], 2) });
  }
  const b = bandAt.get(dataDay)!;
  const ev = evidence(c, t, d, m);
  const th = thermometer(c, t);
  const nt = nextTest(c, t, d);
  const ph = phaseVotes(c, t, d);

  // Price watch: weekly (Friday) close vs 20w SMA and 21w EMA, and the 50w average.
  const fridays = c.dates.map((x, i) => ({ x, i })).filter((p) => new Date(`${p.x}T00:00:00Z`).getUTCDay() === 5 && p.i <= t).map((p) => c.s.close![p.i]!).filter((x): x is number => x != null);
  const sma20w = fridays.slice(-20).reduce((a, b2) => a + b2, 0) / 20;
  let ema21 = fridays[fridays.length - 120]!;
  for (const x of fridays.slice(-119)) ema21 = x * (2 / 22) + ema21 * (1 - 2 / 22);
  const sma50w = fridays.slice(-50).reduce((a, b2) => a + b2, 0) / 50;

  return {
    snapshot: {
      version: 1,
      dataDay,
      builtAt: f.fetchedAt,
      credit: "On-chain data: Bitview (CC BY 4.0). Prices: Binance, CoinMetrics. Macro: FRED, Yahoo. Options: Deribit.",
      sources, errors: f.errors, sourcesCurrent,
      price: { close, spot: f.live.spot ?? null, closes30: c.dates.slice(t - 29, t + 1).map((x, i) => ({ date: x, v: c.s.close![t - 29 + i] })) },
      posture: {
        word: shown, raw: pNow.word, since, days: Math.round((Date.parse(dataDay) - Date.parse(since)) / 86_400_000) + 1,
        order: POSTURES, summary: pNow.summary, routes: { staged: pNow.staged, recoveryBuy: pNow.recoveryBuy, stagedSell: pNow.stagedSell, topSell: pNow.topSell },
        stagedPass: pNow.stagedPass, deepArmed: pNow.deepArmed,
        budget: { buy: { weekly: 20, zones: 50, recovery: 30, tranches: 26 }, sell: { early: 20, zones: 50, breakdown: 30 } },
        zones: pNow.zones, history: raw.slice(-60),
      },
      stage: d.stage, holderSignal: d.holderSignal,
      levels: d.levels, drawdown: d.drawdown, underRpStreak: d.underRpStreak, clocks: d.clocks,
      cwRisk: {
        score: d.cwRisk.score, band: b.band, bandSince: b.since, parts: d.cwRisk.parts, pricePillar: d.cwRisk.price, onchainPillar: d.cwRisk.onchain,
        weeklyRsi: d.cwRisk.weeklyRsi, dist200w: d.cwRisk.dist200w, sma1400: d.cwRisk.sma1400,
        last30: riskSeries.slice(-30).map((x) => ({ date: x.date, v: r(x.score, 6) })),
        weekly: riskSeries.filter((_, i) => i % 7 === (riskSeries.length - 1) % 7).map((x) => ({ date: x.date, v: r(x.score, 4) })),
      },
      checks: d.checks, checksPassed: d.checksPassed, recoveryBar: d.recoveryBar,
      warnings: d.warnings, warningsActive: d.warningsActive, warningsUnknown: d.warningsUnknown,
      lth: d.lth, etf: d.etf,
      proximity: { ...d.proximity, history: proxHist, crashLows },
      deep: d.deep, top: d.top, trend: d.trend, phase: ph,
      scorecard: { lines, longRunDetail: { diffCh: lr.diffCh, hashrateBelowRecord: lr.hashrateBelowRecord, ribbon: lr.ribbon }, lthFlatBar: mo.lthFlatBar },
      evidence: ev, thermometer: th, nextTest: nt,
      macro: { ...m, dxySeries: undefined, line: ml },
      positioning: { options: f.live.options ?? null, funding: f.live.funding ?? null, oiUsd: f.live.oiUsd ?? null, usPremium: f.live.usPremium ?? null, fundingDaily: store.funding.slice(-60), oiDaily: store.oi.slice(-60), skewDaily: store.skew.slice(-60) },
      stablecoins: f.live.stablecoins ? { total: f.live.stablecoins.total, change30d: f.live.stablecoins.change30d, series: f.live.stablecoins.series.slice(-365) } : null,
      priceWatch: { weeklyClose: fridays.at(-1) ?? null, sma20w, ema21w: ema21, sma50w },
      levelsHistory,
    },
    store,
  };
}

export type BtcSnapshot = ReturnType<typeof buildSnapshot>["snapshot"];
