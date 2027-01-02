import { z } from "zod";
import "dotenv/config";

/**
 * Env contract. Validated at boot so the worker fails fast on misconfig.
 * Never read `process.env` anywhere else — import `config` from here.
 */
// Empty strings from .env files should be treated as "unset", not as
// invalid short strings. This lets us ship a template .env with blank fields.
const emptyToUndef = (v: unknown) => (v === "" ? undefined : v);

const LLM_PROVIDERS = ["openai", "openlimits", "moonshot", "codex"] as const;
export type LLMProvider = (typeof LLM_PROVIDERS)[number];

const EnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  LOG_LEVEL: z
    .enum(["trace", "debug", "info", "warn", "error", "fatal"])
    .default("info"),

  SUPABASE_URL: z.preprocess(emptyToUndef, z.string().url()),
  SUPABASE_SERVICE_ROLE_KEY: z.preprocess(
    emptyToUndef,
    z.string().min(1).optional()
  ),

  DATABASE_URL: z.preprocess(emptyToUndef, z.string().min(1).optional()),

  LLM_PROVIDER: z.enum(LLM_PROVIDERS).default("openai"),
  LLM_API_KEY: z.preprocess(emptyToUndef, z.string().min(1).optional()),
  LLM_MODEL: z.string().default("gpt-4o-mini"),
  LLM_BASE_URL: z.preprocess(emptyToUndef, z.string().url().optional()),
  /** LLM_PROVIDER=codex: ChatGPT-subscription OAuth tokens, written by `codex:login`. */
  CODEX_AUTH_FILE: z.string().default("/data/codex/auth.json"),

  TELEGRAM_BOT_TOKEN: z.preprocess(
    emptyToUndef,
    z.string().min(1).optional()
  ),
  TELEGRAM_ADMIN_CHAT_IDS: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    ),

  SITE_URL: z.string().url().default("http://localhost:3000"),

  FRED_API_KEY: z.preprocess(emptyToUndef, z.string().min(1).optional()),
  // FRED blocks the VPS IP; route FRED calls through the Cloudflare worker `fred-proxy` when set.
  FRED_PROXY_URL: z.preprocess(emptyToUndef, z.string().url().optional()),
  FRED_PROXY_TOKEN: z.preprocess(emptyToUndef, z.string().min(1).optional()),

  // Optional CoinGecko demo key — the public endpoint works without it; the
  // key just raises rate limits for the token-unlocks sync.
  COINGECKO_API_KEY: z.preprocess(emptyToUndef, z.string().min(1).optional()),

  KOBEISSI_TOKEN: z.preprocess(emptyToUndef, z.string().min(1).optional()),

  /** Override for the Truth Social RSS mirror URL. Unset = use the adapter's
   *  hardcoded default (`https://trumpstruth.org/feed`). Useful if the mirror
   *  rotates hosts or we point at a self-hosted cache. */
  TRUTH_SOCIAL_RSS_URL: z.preprocess(emptyToUndef, z.string().url().optional()),

  /** Override for the ForexFactory weekly calendar RSS URL. Unset = use the
   *  adapter's hardcoded default
   *  (`https://nfs.faireconomy.media/ff_calendar_thisweek.xml`). Useful if
   *  the upstream mirror rotates hosts or we point at a self-hosted cache. */
  FOREXFACTORY_RSS_URL: z.preprocess(emptyToUndef, z.string().url().optional()),

  /** Comma-separated adapter codes, e.g. "FRED,SC". Empty = all enabled in DB. */
  ENABLED_SOURCES: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    ),

  /** Optional outbound liveness ping target (healthchecks.io, BetterStack
   *  heartbeat URL, custom endpoint, etc.). The worker POSTs to this URL on
   *  boot and every HEARTBEAT_INTERVAL_MIN minutes. Unset = disabled. */
  HEARTBEAT_URL: z.preprocess(emptyToUndef, z.string().url().optional()),
  HEARTBEAT_INTERVAL_MIN: z.coerce.number().int().min(1).max(60).default(5),

  /** Market-data provider for the bars pipeline (Phase B). Keep as an enum so
   *  adding a new provider requires a code change (intentional — forces the
   *  author to also register the adapter). Phase B is not yet deployed, so
   *  both envs are optional; see refine() below for the coupling check. */
  MARKET_DATA_PROVIDER: z
    .preprocess(emptyToUndef, z.enum(["twelvedata"]).optional()),
  MARKET_DATA_API_KEY: z.preprocess(emptyToUndef, z.string().min(1).optional()),

  /** Candles for instrument_bars. Yahoo is keyless; spot metals still use TwelveData when MARKET_DATA_API_KEY is set. */
  BARS_PROVIDER: z.preprocess(emptyToUndef, z.enum(["yahoo", "twelvedata"]).default("yahoo")),

  /** Exchange sync: every 6h the worker asks the API (which alone holds the exchange-key encryption secret) to sync
   *  connected accounts. Both unset = job disabled; EXCHANGE_SYNC_TOKEN must match the API's. */
  API_URL: z.preprocess(emptyToUndef, z.string().url().optional()),
  EXCHANGE_SYNC_TOKEN: z.preprocess(emptyToUndef, z.string().min(16).optional()),

  RSI_REFRESH_DELAY_MS: z.coerce.number().int().min(500).max(30000).default(8000),

  /** Upstash Redis REST creds for single-flight coalescing. Optional —
   *  when unset, singleflight degrades to a direct fetcher() call. */
  UPSTASH_REDIS_REST_URL: z.preprocess(emptyToUndef, z.string().url().optional()),
  UPSTASH_REDIS_REST_TOKEN: z.preprocess(
    emptyToUndef,
    z.string().min(1).optional()
  ),

  /** Xendit payment provider. Both envs optional — when either is unset the
   *  XenditAdapter will not self-register in `adapters/payment/index.ts`,
   *  and `getPaymentAdapter('xendit')` will throw the standard
   *  "unknown adapter" error. */
  XENDIT_SECRET_KEY: z.preprocess(emptyToUndef, z.string().min(1).optional()),
  XENDIT_WEBHOOK_TOKEN: z.preprocess(
    emptyToUndef,
    z.string().min(1).optional()
  ),

  /** Brevo (formerly Sendinblue) transactional email provider. When
   *  BREVO_API_KEY is unset the BrevoAdapter will not self-register in
   *  `adapters/email/index.ts`, and `getEmailAdapter('brevo')` will throw
   *  the standard "unknown adapter" error. EMAIL_PROVIDER is reserved for
   *  the scheduler/webhook wiring (E3/E4) to pick a default sender. */
  EMAIL_PROVIDER: z.preprocess(emptyToUndef, z.enum(["brevo"]).optional()),
  BREVO_API_KEY: z.preprocess(emptyToUndef, z.string().min(1).optional()),
  /** Verified-sender identity used by every outbound email. Brevo (and most
   *  transactional providers) will reject sends from any address that isn't
   *  verified in the provider dashboard. TODO: override these in prod env
   *  before going live — the defaults below are placeholders so dev boots
   *  cleanly. */
  EMAIL_SENDER_EMAIL: z.preprocess(
    emptyToUndef,
    z.string().email().optional()
  ).transform((v) => v ?? "noreply@tradevantage.app"),
  EMAIL_SENDER_NAME: z.preprocess(
    emptyToUndef,
    z.string().min(1).optional()
  ).transform((v) => v ?? "TradeVantage"),

  /** Better Stack (Logtail) log ingestion. When LOGTAIL_SOURCE_TOKEN is set,
   *  the worker's pino logger dual-writes to stdout + Better Stack via the
   *  `@logtail/pino` transport. When unset, the logger is untouched (stdout
   *  only) — the worker never crashes because this env is missing.
   *  LOGTAIL_ENDPOINT is optional and lets you override the ingest host for
   *  region-specific Better Stack sources; the default matches `@logtail/node`
   *  (https://in.logs.betterstack.com). */
  LOGTAIL_SOURCE_TOKEN: z.preprocess(emptyToUndef, z.string().min(1).optional()),
  LOGTAIL_ENDPOINT: z.preprocess(emptyToUndef, z.string().url().optional()),

  /** Sentry error tracking. When SENTRY_DSN is set, the worker calls
   *  `Sentry.init()` at boot via `lib/sentry.ts` and unhandled errors are
   *  reported. Unset = no init, no throw, no extra startup log — matches the
   *  graceful-noop pattern used by Upstash/Brevo/Heartbeat/Logtail.
   *  SENTRY_ENVIRONMENT defaults to NODE_ENV. SENTRY_TRACES_SAMPLE_RATE is
   *  reserved for future perf tuning; default 0 ships zero performance
   *  traffic until explicitly turned up. */
  SENTRY_DSN: z.preprocess(emptyToUndef, z.string().url().optional()),
  SENTRY_ENVIRONMENT: z.preprocess(emptyToUndef, z.string().min(1).optional()),
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0),
})
.refine(
  (env) =>
    (env.MARKET_DATA_PROVIDER === undefined) ===
    (env.MARKET_DATA_API_KEY === undefined),
  {
    message:
      "MARKET_DATA_PROVIDER and MARKET_DATA_API_KEY must be set together (or both unset).",
    path: ["MARKET_DATA_API_KEY"],
  }
);

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error(
    "[worker] invalid env:",
    JSON.stringify(parsed.error.format(), null, 2)
  );
  process.exit(1);
}

export const config = parsed.data;
