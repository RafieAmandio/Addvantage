import { createHmac } from "node:crypto";

/**
 * Read-only BingX REST client. GET only, and only the paths below: there is no way to
 * reach an order, transfer or withdraw endpoint from here. A test pins this.
 */
export const BINGX_BASE = "https://open-api.bingx.com";

export const PATHS = {
  permissions: "/openApi/v1/account/apiPermissions",
  swapFills: "/openApi/swap/v2/trade/allFillOrders",
  swapPositions: "/openApi/swap/v2/trade/positionHistory",
  spotOrders: "/openApi/spot/v1/trade/historyOrders",
} as const;
export const ALLOWED_PATHS: ReadonlySet<string> = new Set(Object.values(PATHS));

const RECV_WINDOW = 5000;
const SAFE = /^[A-Za-z0-9_.-]+$/;

export class BingxError extends Error {
  constructor(
    public code: number,
    message: string,
  ) {
    super(message);
    this.name = "BingxError";
  }
}

/** HMAC-SHA256 of the exact query string, lowercase hex (BingX "Signature Authentication"). */
export const sign = (secret: string, query: string) => createHmac("sha256", secret).update(query).digest("hex");

/** Sorted key=value query with timestamp and recvWindow, signature appended last. */
export function signedQuery(params: Record<string, string | number>, secret: string, now: number): string {
  const all: Record<string, string | number> = { ...params, recvWindow: RECV_WINDOW, timestamp: now };
  for (const [k, v] of Object.entries(all)) if (!SAFE.test(String(v))) throw new Error(`Unsafe BingX param ${k}`);
  const qs = Object.keys(all)
    .sort()
    .map((k) => `${k}=${all[k]}`)
    .join("&");
  return `${qs}&signature=${sign(secret, qs)}`;
}

/** Order and position ids are int64; quote long integers before JSON.parse so they survive as strings. */
export const parseJson = (text: string) => JSON.parse(text.replace(/([:,[]\s*)(-?\d{16,})(?=\s*[,\]}])/g, '$1"$2"'));

export interface BingxClient {
  get<T = unknown>(path: string, params?: Record<string, string | number>): Promise<T>;
}

export function createBingxClient(opts: {
  apiKey: string;
  secret: string;
  fetch?: typeof fetch;
  /** Gap between calls. 250ms keeps every endpoint we use under its 5/s per-UID limit. */
  gapMs?: number;
  now?: () => number;
}): BingxClient {
  const f = opts.fetch ?? fetch;
  const gap = opts.gapMs ?? 250;
  const now = opts.now ?? Date.now;
  let last = 0;
  const wait = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

  async function get<T>(path: string, params: Record<string, string | number> = {}, attempt = 0): Promise<T> {
    if (!ALLOWED_PATHS.has(path)) throw new Error(`BingX path not allowed: ${path}`);
    await wait(last + gap - Date.now());
    last = Date.now();
    const res = await f(`${BINGX_BASE}${path}?${signedQuery(params, opts.secret, now())}`, {
      method: "GET",
      headers: { "X-BX-APIKEY": opts.apiKey },
      signal: AbortSignal.timeout(15_000),
    });
    const body = res.ok ? parseJson(await res.text()) : null;
    const code = body ? Number(body.code) : res.status;
    // Rate limited: back off once, then give up for this sync.
    if ((code === 429 || code === 100410) && attempt < 2) {
      await wait(gap ? 2000 * (attempt + 1) : 0);
      return get<T>(path, params, attempt + 1);
    }
    if (!body) throw new BingxError(res.status, `BingX HTTP ${res.status}`);
    if (code !== 0) throw new BingxError(code, String(body.msg || `BingX error ${code}`));
    return body.data as T;
  }

  return { get };
}
