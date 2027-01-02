import { z } from "zod";
import { applicantEmail } from "./early-access";
import { bingxUidField } from "./giveaway";

/**
 * Batch applications (tradevantage.gg/batch). People apply, and whoever finishes is offered
 * a seat while any of BATCH_SEATS are free; after that they wait in line. A seat is kept by paying in time.
 */

// The batch new applications go into. Bump it when the next batch opens.
export const BATCH_CURRENT = "2027";
export const BATCH_STARTS = "Monday, 4 January 2027";
/** Applications open at 00:00 WIB on BATCH_STARTS. The page counts down to it and the API refuses earlier submissions. */
export const BATCH_OPENS_AT = "2027-01-04T00:00:00+07:00";
export const batchIsOpen = (now = Date.now()) => now >= Date.parse(BATCH_OPENS_AT);

export const BATCH_SEATS = 50;
/** Why there is a limit at all. True, and said everywhere the limit is. */
export const BATCH_WHY = `The mentoring is one on one, so there are only ${BATCH_SEATS} seats.`;
/** What a seat includes: picture, name, one line (may be empty). Same list on the site and in the emails. */
export const BATCH_INCLUDES = [
  ["mentoring", "One-on-one mentoring", ""],
  ["library", "Education library", "Every module, to watch in your own time."],
  ["tools", "News and tools", "What moves the market, and the economic calendar."],
  ["channels", "Private channels", "Closed to the public."],
  ["classes", "Live classes", "Optional. Join when you want."],
] as const;
/** Full price. A referral code takes a percentage off; each person's USDT price is then a few cents lower, to tell payments apart. */
export const BATCH_PRICE = { usdt: 850, idr: 18_000_000 } as const;
/** The BingX race: the first `winners` paid seats to pass KYC, deposit `deposit` dollars and trade once each get `prize` dollars. */
export const BATCH_RACE = { winners: 10, prize: 100, deposit: 1000 } as const;
/** What BingX says about someone's account. `deposit` is in dollars, since applications opened. */
export interface BingxSteps {
  ours: boolean;
  kyc: boolean;
  deposit: number;
  traded: boolean;
}
export const bingxFinished = (s: BingxSteps | null) => !!s && s.ours && s.kyc && s.traded && s.deposit >= BATCH_RACE.deposit;
/** How long an accepted person has to pay before the seat goes to the next in line. */
export const BATCH_PAY_DAYS = 3;
/** The answer goes out at a random moment in this window after applying. */
export const BATCH_ANSWER_MINUTES = { min: 45, max: 120 } as const;
/** The desk's USDT wallet, TRC20 on Tron. */
export const USDT_WALLET = "TL2sphSJFtRkS1CHbRhBRLBL7utxHkKo7T";

// "paid" keeps the seat for good; "expired" did not pay in time.
export const BATCH_STATUSES = ["submitted", "accepted", "paid", "expired", "waitlisted", "declined"] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];
export const BATCH_DECISIONS = ["accepted", "waitlisted", "declined"] as const;

export const BATCH_EXPERIENCE = ["lt1", "1-3", "3-5", "5+"] as const;
export const BATCH_EXPERIENCE_LABELS: Record<(typeof BATCH_EXPERIENCE)[number], string> = {
  lt1: "Under 1 year",
  "1-3": "1 to 3 years",
  "3-5": "3 to 5 years",
  "5+": "5 years or more",
};
export const BATCH_MARKETS = ["forex", "indices", "commodities", "crypto", "stocks"] as const;
export const BATCH_BROKERS = ["exness", "bingx", "other", "none"] as const;

const pick = { errorMap: () => ({ message: "Pick one" }) };
const name = z.string().trim().min(2, "Enter your name").max(120);
// Telegram username (5 to 32 letters, digits or _), stored as "@handle".
export const TELEGRAM_HANDLE_RE = /^@?[A-Za-z0-9_]{5,32}$/;
export const telegramHandle = z
  .string()
  .trim()
  .regex(TELEGRAM_HANDLE_RE, "Enter your Telegram handle, like @yourname")
  .transform((s) => (s.startsWith("@") ? s : `@${s}`));
const contact = telegramHandle;

export const BatchAnswersSchema = z.object({
  experience: z.enum(BATCH_EXPERIENCE, pick),
  markets: z.array(z.enum(BATCH_MARKETS)).min(1, "Pick at least one market").max(BATCH_MARKETS.length),
  broker: z.enum(BATCH_BROKERS, pick),
  // The one written answer. The desk reads it before the seat goes out, and the seat email says so.
  goal: z.string().trim().min(80, "Write at least 80 characters").max(1500),
  // Older applications also have this one.
  process: z.string().trim().max(1500).optional(),
});
export type BatchAnswers = z.infer<typeof BatchAnswersSchema>;

export const BatchApplicationSchema = z.object({
  email: applicantEmail,
  name,
  contact,
  answers: BatchAnswersSchema,
  referral: z.string().trim().toUpperCase().max(40).optional(),
  // Honeypot: real users never fill this; bots do.
  website: z.string().max(0).optional(),
});
export type BatchApplicationInput = z.infer<typeof BatchApplicationSchema>;

// The form saves as it goes: the email first, then each finished step. An unfinished row has status "started".
export const BatchStartSchema = z.object({ email: applicantEmail, website: z.string().max(0).optional() });
export type BatchStartInput = z.infer<typeof BatchStartSchema>;
export const BatchYouSchema = z.object({ name, contact });
export const BatchTradingSchema = BatchAnswersSchema.pick({ experience: true, markets: true, broker: true });
export const BatchStepSchema = z.object({
  id: z.string().uuid(),
  email: applicantEmail,
  you: BatchYouSchema.optional(),
  trading: BatchTradingSchema.optional(),
});
export type BatchStepInput = z.infer<typeof BatchStepSchema>;

export const BatchReferralSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,40}$/, "3 to 40 letters or numbers"),
  owner: z.string().trim().min(1, "Whose code is it?").max(120),
  percent: z.coerce.number().int().min(1).max(90),
  active: z.boolean().default(true),
});
export type BatchReferralInput = z.infer<typeof BatchReferralSchema>;

/** What someone sees on their own payment page. */
export interface BatchPayView {
  name: string;
  seatNo: number | null;
  status: BatchStatus;
  payBy: string;
  usdt: number;
  idr: number;
  percent: number;
  hasReceipt: boolean;
  /** Their place in the BingX race. `steps` is null while nobody has checked, `place` once they finished. */
  bingx: { uid: string | null; steps: BingxSteps | null; place: number | null; left: number };
}
export const BatchBingxSchema = z.object({ uid: bingxUidField });

export const BatchReviewSchema = z.object({
  status: z.enum(BATCH_DECISIONS),
  note: z.string().trim().max(500).optional(),
});
export type BatchReviewInput = z.infer<typeof BatchReviewSchema>;

// Waitlist before applications open: just an email. The desk emails everyone on it when the form opens.
export const BatchWaitlistSchema = z.object({
  email: applicantEmail,
  website: z.string().max(0).optional(),
});
export type BatchWaitlistInput = z.infer<typeof BatchWaitlistSchema>;

// Stream intake (tradevantage.gg/apply): a one-day form for a live stream. Stored as batch
// applications under its own batch key, so the admin and review flow are shared.
export const STREAM_BATCH = "stream-2026-12-06";
export const STREAM_RESULT_TIME = "16:00 WIB";

const telegram = z.string().trim().min(2, "Enter your Telegram").max(64);

// Step 1. Saved the moment they continue, so drop-offs are still captured.
export const StreamLeadSchema = z.object({
  name,
  email: applicantEmail,
  telegram,
  website: z.string().max(0).optional(),
});
export type StreamLeadInput = z.infer<typeof StreamLeadSchema>;

// The stream form only asks experience and markets.
export const StreamAnswersSchema = BatchAnswersSchema.pick({ experience: true, markets: true });
export const StreamSubmitSchema = z.object({
  id: z.string().uuid(),
  email: applicantEmail,
  answers: StreamAnswersSchema,
  follow: z
    .object({ instagram: z.string().url().optional(), tiktok: z.string().url().optional() })
    .refine((f) => f.instagram || f.tiktok, "Upload a screenshot of you following us"),
});
export type StreamSubmitInput = z.infer<typeof StreamSubmitSchema>;
