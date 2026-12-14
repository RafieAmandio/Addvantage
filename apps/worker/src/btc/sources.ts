import { retry } from "../lib/retry";

/**
 * Free daily inputs for the Bitcoin cycle desk. No keys except the optional
 * SoSoValue key for ETF flows. Every series lands on one UTC day axis that
 * starts 2010-07-18 and ends at the last finished day.
 *
 * Bitview data is CC BY 4.0: the page credits "Bitview".
 */

export type Col = (number | null)[];
export interface Daily {
  dates: string[];
  s: Record<string, Col>;
}

const UA = { "User-Agent": "Mozilla/5.0 TradeVantage" };
const DAY = 86_400_000;
export const AXIS_START = "2010-07-18";

export const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`);

async function getText(url: string, init: RequestInit = {}): Promise<string> {
  return retry(
    async () => {
      const res = await fetch(url, { ...init, headers: { ...UA, ...(init.headers ?? {}) } });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url.split("?")[0]}`);
      return res.text();
    },
    { label: "btc.fetch", attempts: 3 },
  );
}
const getJson = async <T>(url: string, init?: RequestInit) => JSON.parse(await getText(url, init)) as T;

export const BV_SERIES = [
  "price_close", "realized_price", "sth_realized_price", "lth_realized_price", "true_market_mean", "cvdd",
  "balanced_price", "terminal_price", "mvrv", "mvrv_z", "nupl", "sth_nupl", "aviv", "supply_in_profit_share",
  "puell_multiple", "lth_sopr_24h", "sth_sopr_24h", "sopr_24h", "lth_mvrv", "sth_mvrv", "lth_supply",
  "lth_supply_delta_1m", "lth_realized_loss_sum_24h", "liveliness", "reserve_risk", "rhodl_ratio", "market_cap",
  "thermo_cap", "hashrate_sma_1m", "hashrate_sma_2m", "difficulty", "balance_1k_to_10k_btc_address_count",
  "balance_10k_to_100k_btc_address_count", "balance_over_100k_btc_address_count", "realized_loss_sum_24h",
  "circulating_supply", "realized_cap", "balance_100_to_1k_btc_supply", "balance_1k_to_10k_btc_supply",
  "balance_10k_to_100k_btc_supply", "balance_over_100k_btc_supply",
] as const;

/** Bitview day1 series by date. The live (unfinished) day is dropped by the caller. */
async function bitview(): Promise<Record<string, Map<string, number>>> {
  const out: Record<string, Map<string, number>> = {};
  // Map index to date with Bitview's own date series (never compute it from an epoch).
  const dateRow = await getJson<{ start: number; data: string[] }>("https://bitview.space/api/series/date/day1?start=0");
  const dateAt = (i: number) => dateRow.data[i - dateRow.start];
  // Bitview caps request weight at 320k per call, so one full-history series per call, 6 at a time.
  for (let i = 0; i < BV_SERIES.length; i += 6) {
    await Promise.all(
      BV_SERIES.slice(i, i + 6).map(async (name) => {
        const r = await getJson<{ start: number; data: (number | null)[] }>(`https://bitview.space/api/series/${name}/day1?start=0`);
        const m = new Map<string, number>();
        r.data.forEach((v, j) => {
          const d = dateAt(r.start + j);
          if (v !== null && Number.isFinite(v) && d) m.set(d, v);
        });
        out[name] = m;
      }),
    );
  }
  return out;
}

/** Binance BTCUSDT daily closes from 2017-08-17. */
async function binanceCloses(): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  let start = Date.UTC(2017, 7, 17);
  for (;;) {
    const k = await getJson<[number, string, string, string, string][]>(
      `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=1000&startTime=${start}`,
    );
    for (const r of k) m.set(iso(r[0]), Number(r[4]));
    if (k.length < 1000) break;
    start = k.at(-1)![0] + DAY;
  }
  return m;
}

/** CoinMetrics community: PriceUSD (pre-2017 close) and exchange supply. One day late. */
async function coinMetrics(): Promise<{ price: Map<string, number>; exch: Map<string, number> }> {
  const price = new Map<string, number>();
  const exch = new Map<string, number>();
  let url: string | undefined =
    "https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=btc&metrics=PriceUSD,SplyExNtv&frequency=1d&page_size=10000&start_time=2010-07-18";
  while (url) {
    const r: { data: { time: string; PriceUSD?: string; SplyExNtv?: string }[]; next_page_url?: string } = await getJson(url);
    for (const d of r.data) {
      const day = d.time.slice(0, 10);
      if (d.PriceUSD) price.set(day, Number(d.PriceUSD));
      if (d.SplyExNtv) exch.set(day, Number(d.SplyExNtv));
    }
    url = r.next_page_url;
  }
  return { price, exch };
}

/** FRED: JSON API when FRED_API_KEY is set (the CSV host hangs from the prod VPS), else keyless CSV. */
export async function fred(id: string): Promise<{ date: string; v: number }[]> {
  const key = process.env.FRED_API_KEY;
  const rows = key
    ? (await getJson<{ observations: { date: string; value: string }[] }>(
        `https://api.stlouisfed.org/fred/series/observations?series_id=${id}&file_type=json&api_key=${key}`,
      )).observations.map((o) => [o.date, o.value])
    : (await getText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`)).trim().split("\n").slice(1).map((l) => l.split(","));
  return rows
    .filter(([, v]) => v && v !== "." && Number.isFinite(Number(v)))
    .map(([date, v]) => ({ date: date!, v: Number(v) }));
}

export const FRED_IDS = ["M2SL", "WALCL", "WTREGEN", "RRPONTSYD", "DFII10", "T10Y2Y", "BAMLH0A0HYM2", "VIXCLS", "SOFR", "IORB"] as const;

/** Yahoo daily closes (and volume) for the last ~5 years. */
async function yahoo(symbol: string): Promise<{ close: Map<string, number>; volume: Map<string, number> }> {
  type Chart = { chart: { result: { timestamp: number[]; indicators: { quote: { close: (number | null)[]; volume: (number | null)[] }[] } }[] } };
  const d = await getJson<Chart>(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d`);
  const r = d.chart.result[0]!;
  const q = r.indicators.quote[0]!;
  const close = new Map<string, number>();
  const volume = new Map<string, number>();
  r.timestamp.forEach((t, i) => {
    const day = iso(t * 1000);
    if (q.close[i] != null) close.set(day, q.close[i]!);
    if (q.volume[i] != null) volume.set(day, q.volume[i]!);
  });
  return { close, volume };
}

export interface LiveReads {
  /** Deribit options, read now. */
  options?: { putCall: number; dvol: number; frontIv: number; backIv: number; skew25d1w: number | null };
  /** 8h funding annualised, % a year: OI-weighted Binance/OKX/Bybit 7d average and today. */
  funding?: { avg7d: number; today: number; byVenue: Record<string, number> };
  /** Futures open interest in USD across Binance/OKX/Bybit. */
  oiUsd?: number;
  /** Coinbase BTC-USD vs Binance BTCUSDT, %. */
  usPremium?: number;
  stablecoins?: { total: number; change30d: number; series: { date: string; v: number }[] };
  spot?: number;
  fundingDaily?: { date: string; v: number }[];
  oiDaily?: { date: string; v: number }[];
}

/** Deribit: put/call by OI, DVOL, front (3-10d) vs back (>60d) ATM IV, 1-week 25-delta skew (put IV minus call IV, as a fraction). */
const normCdf = (x: number) => {
  // Abramowitz-Stegun 26.2.17, error < 7.5e-8.
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
};
export const bsDelta = (type: "C" | "P", S: number, K: number, vol: number, T: number) => {
  if (!(vol > 0 && T > 0)) return NaN;
  const d1 = (Math.log(S / K) + (vol * vol * T) / 2) / (vol * Math.sqrt(T));
  return type === "C" ? normCdf(d1) : normCdf(d1) - 1;
};

async function deribit(spot: number): Promise<LiveReads["options"]> {
  type Book = { instrument_name: string; open_interest: number; mark_iv: number; underlying_price: number };
  const book = (await getJson<{ result: Book[] }>(
    "https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=option",
  )).result;
  let puts = 0;
  let calls = 0;
  const now = Date.now();
  const MON: Record<string, number> = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
  const parsed = book.flatMap((b) => {
    const m = b.instrument_name.match(/^BTC-(\d{1,2})([A-Z]{3})(\d{2})-(\d+)-([CP])$/);
    if (!m) return [];
    if (m[5] === "P") puts += b.open_interest;
    else calls += b.open_interest;
    const exp = Date.UTC(2000 + Number(m[3]), MON[m[2]!]!, Number(m[1]), 8);
    return [{ name: b.instrument_name, days: (exp - now) / DAY, strike: Number(m[4]), type: m[5] as "C" | "P", iv: b.mark_iv, oi: b.open_interest }];
  });
  const dvolRes = await getJson<{ result: { data: [number, number, number, number, number][] } }>(
    `https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&resolution=3600&start_timestamp=${now - 6 * 3600_000}&end_timestamp=${now}`,
  );
  const dvol = dvolRes.result.data.at(-1)?.[4] ?? NaN;
  const atmIv = (lo: number, hi: number) => {
    const xs = parsed.filter((p) => p.days >= lo && p.days <= hi && p.iv > 0);
    const byExp = new Map<number, typeof xs>();
    for (const x of xs) byExp.set(Math.round(x.days * 10), [...(byExp.get(Math.round(x.days * 10)) ?? []), x]);
    const ivs = [...byExp.values()].map((g) => g.reduce((a, b) => (Math.abs(b.strike - spot) < Math.abs(a.strike - spot) ? b : a)).iv);
    return ivs.length ? ivs.reduce((a, b) => a + b, 0) / ivs.length : NaN;
  };
  // 25-delta skew on the expiry nearest 7 days: needs deltas, so read tickers for that expiry only.
  let skew: number | null = null;
  const exps = [...new Set(parsed.map((p) => p.days))].filter((d) => d > 2);
  if (exps.length) {
    const target = exps.reduce((a, b) => (Math.abs(b - 7) < Math.abs(a - 7) ? b : a));
    const chain = parsed.filter((p) => p.days === target && Math.abs(p.strike / spot - 1) < 0.15);
    // Black-Scholes delta from the book's mark IV (r = 0): one call instead of one ticker per strike,
    // which hit Deribit's 429 limit. vague: Deribit's own greeks differ slightly for inverse options.
    const ticks = chain.map((c) => ({ ...c, delta: bsDelta(c.type, spot, c.strike, c.iv / 100, c.days / 365) }));
    const ok = ticks.filter((t) => Number.isFinite(t.delta));
    const near = (type: "C" | "P", d: number) => {
      const xs = ok.filter((t) => t.type === type);
      return xs.length ? xs.reduce((a, b) => (Math.abs(b.delta - d) < Math.abs(a.delta - d) ? b : a)).iv : NaN;
    };
    const s = (near("P", -0.25) - near("C", 0.25)) / 100;
    skew = Number.isFinite(s) ? s : null;
  }
  return { putCall: calls ? puts / calls : NaN, dvol, frontIv: atmIv(3, 10), backIv: atmIv(60, 400), skew25d1w: skew };
}

const ann = (r8h: number) => r8h * 3 * 365 * 100;

async function funding(): Promise<NonNullable<LiveReads["funding"]> & { oi: Record<string, number>; daily: { date: string; v: number }[]; oiDaily: { date: string; v: number }[] }> {
  const since = Date.now() - 45 * DAY;
  type R = { t: number; r: number };
  const okxPage = async (after?: string) =>
    getJson<{ data: { fundingTime: string; fundingRate: string }[] }>(
      `https://www.okx.com/api/v5/public/funding-rate-history?instId=BTC-USDT-SWAP&limit=100${after ? `&after=${after}` : ""}`,
    ).then((x) => x.data.map((d) => ({ t: Number(d.fundingTime), r: Number(d.fundingRate) })));
  const [bn, okx1, bybit] = await Promise.all([
    getJson<{ fundingTime: number; fundingRate: string }[]>(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=BTCUSDT&startTime=${since}&limit=1000`),
    okxPage(),
    getJson<{ result: { list: { fundingRateTimestamp: string; fundingRate: string }[] } }>("https://api.bybit.com/v5/market/funding/history?category=linear&symbol=BTCUSDT&limit=200"),
  ]);
  const okx2 = okx1.length ? await okxPage(String(Math.min(...okx1.map((x) => x.t)))).catch(() => [] as R[]) : [];
  const venues: Record<string, R[]> = {
    binance: bn.map((x) => ({ t: x.fundingTime, r: Number(x.fundingRate) })),
    okx: [...okx1, ...okx2],
    bybit: bybit.result.list.map((x) => ({ t: Number(x.fundingRateTimestamp), r: Number(x.fundingRate) })),
  };
  const [bOi, oOi, yOi, px, bHist, yHist] = await Promise.all([
    getJson<{ openInterest: string }>("https://fapi.binance.com/fapi/v1/openInterest?symbol=BTCUSDT").then((x) => Number(x.openInterest)),
    getJson<{ data: { oiCcy: string }[] }>("https://www.okx.com/api/v5/public/open-interest?instType=SWAP&instId=BTC-USDT-SWAP").then((x) => Number(x.data[0]!.oiCcy)),
    getJson<{ result: { list: { openInterest: string }[] } }>("https://api.bybit.com/v5/market/open-interest?category=linear&symbol=BTCUSDT&intervalTime=1h&limit=1").then((x) => Number(x.result.list[0]!.openInterest)),
    getJson<{ price: string }>("https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT").then((x) => Number(x.price)),
    getJson<{ timestamp: number; sumOpenInterestValue: string }[]>("https://fapi.binance.com/futures/data/openInterestHist?symbol=BTCUSDT&period=1d&limit=30"),
    getJson<{ result: { list: { timestamp: string; openInterest: string }[] } }>("https://api.bybit.com/v5/market/open-interest?category=linear&symbol=BTCUSDT&intervalTime=1d&limit=30"),
  ]);
  const oi = { binance: bOi * px, okx: oOi * px, bybit: yOi * px };
  const wSum = oi.binance + oi.okx + oi.bybit;

  // Daily OI-weighted annualised funding: mean of each venue's prints that UTC day, weighted by today's OI.
  const byDay = new Map<string, Record<string, number[]>>();
  for (const [v, rows] of Object.entries(venues))
    for (const x of rows) {
      const d = iso(x.t);
      const m = byDay.get(d) ?? {};
      (m[v] ??= []).push(x.r);
      byDay.set(d, m);
    }
  const today = iso(Date.now());
  const daily = [...byDay.entries()]
    .filter(([d]) => d < today)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, m]) => {
      let num = 0;
      let den = 0;
      for (const [v, rs] of Object.entries(m)) {
        const w = oi[v as keyof typeof oi];
        num += ann(rs.reduce((a, b) => a + b, 0) / rs.length) * w;
        den += w;
      }
      return { date, v: num / den };
    });
  const byVenue: Record<string, number> = {};
  for (const [v, rows] of Object.entries(venues)) {
    const last7 = rows.filter((x) => x.t >= Date.now() - 7 * DAY);
    byVenue[v] = ann(last7.reduce((a, b) => a + b.r, 0) / (last7.length || 1));
  }
  const avg7d = Object.entries(byVenue).reduce((s, [v, x]) => s + x * (oi[v as keyof typeof oi] / wSum), 0);
  const last = daily.at(-1)?.v ?? avg7d;

  const bMap = new Map(bHist.map((x) => [iso(x.timestamp), Number(x.sumOpenInterestValue)]));
  const oiDaily = yHist.result.list
    .map((x) => ({ date: iso(Number(x.timestamp)), btc: Number(x.openInterest) }))
    .filter((x) => bMap.has(x.date))
    .map((x) => ({ date: x.date, v: bMap.get(x.date)! + x.btc * px }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { avg7d, today: last, byVenue, oi, daily, oiDaily };
}

async function stablecoins(): Promise<LiveReads["stablecoins"]> {
  const read = (id: number) =>
    getJson<{ date: string; totalCirculatingUSD: { peggedUSD: number } }[]>(`https://stablecoins.llama.fi/stablecoincharts/all?stablecoin=${id}`);
  const [usdt, usdc] = await Promise.all([read(1), read(2)]);
  const m = new Map<string, number>();
  for (const r of [...usdt, ...usdc]) {
    const d = iso(Number(r.date) * 1000);
    m.set(d, (m.get(d) ?? 0) + (r.totalCirculatingUSD?.peggedUSD ?? 0));
  }
  const series = [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, v })).slice(-400);
  const last = series.at(-1)!;
  const prior = series.at(-31)!;
  return { total: last.v, change30d: (last.v / prior.v - 1) * 100, series };
}

async function usPremium(): Promise<number> {
  const [cb, bn] = await Promise.all([
    getJson<{ data: { amount: string } }>("https://api.coinbase.com/v2/prices/BTC-USD/spot").then((x) => Number(x.data.amount)),
    getJson<{ price: string }>("https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT").then((x) => Number(x.price)),
  ]);
  return (cb / bn - 1) * 100;
}

export interface EtfFlows {
  /** Daily total net inflow in USD by trading date. */
  daily: { date: string; net: number; holdingsBtc?: number }[];
}

/**
 * SoSoValue US BTC spot ETF daily totals. Needs SOSOVALUE_API_KEY; without it ETF rules read Unavailable.
 * The API serves about a month, so build.ts merges each pull into the stored history.
 */
async function sosovalue(key: string): Promise<EtfFlows> {
  const raw = await getJson<unknown>("https://openapi.sosovalue.com/openapi/v1/etfs/summary-history?symbol=BTC&country_code=US&limit=300", {
    headers: { "x-soso-api-key": key },
  });
  // Docs show a bare array; tolerate a {code, data} envelope too.
  const rows = (Array.isArray(raw) ? raw : (raw as { data?: unknown }).data) as { date: string; total_net_inflow: number | string | null }[] | undefined;
  if (!Array.isArray(rows)) throw new Error(`SoSoValue unexpected response: ${JSON.stringify(raw).slice(0, 120)}`);
  // Backfill try: the older v2 chart serves ~300 days. Soft: if the host refuses it, the store builds history instead.
  const v2 = await getJson<{ code: number; data: { date: string; totalNetInflow: number | null }[] }>(
    "https://openapi.sosovalue.com/openapi/v2/etf/historicalInflowChart",
    { method: "POST", headers: { "x-soso-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify({ type: "us-btc-spot" }) },
  ).then((r) => (r.code === 0 && Array.isArray(r.data) ? r.data : []), () => []);
  const recent = new Set(rows.map((d) => d.date));
  return {
    daily: [
      ...v2.filter((d) => d.totalNetInflow != null && !recent.has(d.date)).map((d) => ({ date: d.date, total_net_inflow: d.totalNetInflow })),
      ...rows,
    ]
      .filter((d) => d.total_net_inflow != null)
      .map((d) => ({ date: d.date, net: Number(d.total_net_inflow) }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export interface Fetched {
  daily: Daily;
  fred: Record<string, { date: string; v: number }[]>;
  dxy: Map<string, number>;
  spx: Map<string, number>;
  ibit: { close: Map<string, number>; volume: Map<string, number> };
  live: LiveReads;
  etf: EtfFlows | null;
  errors: string[];
  fetchedAt: string;
}

/** Pull everything. Slow sources that fail land in `errors` and their reads go Unavailable; price and Bitview are required. */
export async function fetchAll(now = new Date()): Promise<Fetched> {
  const errors: string[] = [];
  const soft = async <T>(label: string, p: Promise<T>): Promise<T | undefined> => {
    try {
      return await p;
    } catch (e) {
      errors.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
      return undefined;
    }
  };

  const [bv, bn, cm] = await Promise.all([bitview(), binanceCloses(), coinMetrics()]);
  const today = iso(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const lastDay = iso(dayMs(today) - DAY);

  const dates: string[] = [];
  for (let t = dayMs(AXIS_START); t <= dayMs(lastDay); t += DAY) dates.push(iso(t));
  const col = (m?: Map<string, number>): Col => dates.map((d) => m?.get(d) ?? null);

  const s: Record<string, Col> = {};
  for (const n of BV_SERIES) s[n] = col(bv[n]);
  // Close: Binance from 2017-08-17, CoinMetrics before (SPEC 2.1).
  s.close = dates.map((d) => (d >= "2017-08-17" ? (bn.get(d) ?? null) : (cm.price.get(d) ?? null)));
  s.exch_supply = col(cm.exch);

  const fredOut: Record<string, { date: string; v: number }[]> = {};
  await Promise.all(FRED_IDS.map(async (id) => { fredOut[id] = (await soft(`fred ${id}`, fred(id))) ?? []; }));

  const [dxy, spx, ibit] = await Promise.all([
    soft("yahoo DXY", yahoo("DX-Y.NYB")),
    soft("yahoo SPX", yahoo("^GSPC")),
    soft("yahoo IBIT", yahoo("IBIT")),
  ]);

  const spot = bn.get(today) ?? (s.close.at(-1) as number);
  const [options, fund, stables, prem] = await Promise.all([
    soft("deribit", deribit(spot)),
    soft("funding", funding()),
    soft("stablecoins", stablecoins()),
    soft("us premium", usPremium()),
  ]);

  const key = process.env.SOSOVALUE_API_KEY;
  const etf = key ? ((await soft("sosovalue", sosovalue(key))) ?? null) : null;
  if (!key) errors.push("etf: SOSOVALUE_API_KEY not set");

  return {
    daily: { dates, s },
    fred: fredOut,
    dxy: dxy?.close ?? new Map(),
    spx: spx?.close ?? new Map(),
    ibit: ibit ?? { close: new Map(), volume: new Map() },
    live: {
      options,
      funding: fund ? { avg7d: fund.avg7d, today: fund.today, byVenue: fund.byVenue } : undefined,
      fundingDaily: fund?.daily,
      oiDaily: fund?.oiDaily,
      oiUsd: fund ? Object.values(fund.oi).reduce((a, b) => a + b, 0) : undefined,
      usPremium: prem,
      stablecoins: stables,
      spot,
    },
    etf,
    errors,
    fetchedAt: now.toISOString(),
  };
}
