"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import {
  BATCH_CURRENT,
  BATCH_EXPERIENCE,
  BATCH_EXPERIENCE_LABELS,
  BatchApplicationSchema,
  BatchStartSchema,
  BatchTradingSchema,
  BatchYouSchema,
  type BatchAnswers,
} from "@tradevantage/shared/schema";
import { saveBatchStep, startBatchApplication, submitBatchApplication } from "@/features/batch/actions";

export const MARKETS = [
  { value: "forex", label: "Forex" },
  { value: "indices", label: "Indices" },
  { value: "commodities", label: "Commodities" },
  { value: "crypto", label: "Crypto" },
  { value: "stocks", label: "Stocks" },
] as const;
export const BROKERS = [
  { value: "exness", label: "Exness" },
  { value: "bingx", label: "BingX" },
  { value: "other", label: "Another broker" },
  { value: "none", label: "No live account yet" },
] as const;
export const EXPERIENCE = BATCH_EXPERIENCE.map((v) => ({ value: v, label: BATCH_EXPERIENCE_LABELS[v] }));

export const input =
  "mt-2 w-full rounded-[10px] border border-tv-stone bg-tv-white px-3.5 text-[16px] text-tv-ink outline-none transition-colors placeholder:text-tv-mute/70 hover:border-tv-graphite focus:border-tv-ink aria-[invalid=true]:border-tv-downpaper";
const labelCls = "block text-[15px] font-medium text-tv-ink";
const hintCls = "mt-1.5 text-[13px] leading-[1.45] text-tv-mute";
export const errCls = "mt-1.5 text-[13px] leading-[1.45] text-tv-downpaper";

const primary =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-tv-ink px-[22px] text-[16px] font-semibold text-tv-paper transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tv-ink focus-visible:ring-offset-2 disabled:opacity-50 sm:w-auto";

const TITLES = ["What's your email?", "Who are you?", "How do you trade?", "One question."] as const;

type Form = { email: string; name: string; contact: string; referral: string; answers: Partial<BatchAnswers> & { markets: BatchAnswers["markets"] } };
const EMPTY: Form = { email: "", name: "", contact: "", referral: "", answers: { markets: [], goal: "" } };

// What they typed stays on their own device, so a reload or the reminder email brings them back to the same step.
const KEY = `tv-batch-${BATCH_CURRENT}`;
// When their answer is due, so the timer is still there if they come back.
const ANSWER_KEY = `${KEY}-answer`;
const TELEGRAM_KEY = `${KEY}-telegram`;
type Draft = { f: Form; id: string; step: number };
const readDraft = (): Draft | null => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "null") as Draft | null;
    return d?.id && d.f?.answers ? d : null;
  } catch {
    return null;
  }
};

/** One short step at a time. The email is saved first and every finished step after it, so the desk sees where people stop. */
export function BatchApplyForm() {
  const [f, setF] = useState<Form>(EMPTY);
  const [id, setId] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [website, setWebsite] = useState(""); // honeypot
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<"sent" | "already" | null>(null);
  const [answerAt, setAnswerAt] = useState<string | null>(null);
  const [telegram, setTelegram] = useState<string | null>(null);
  const top = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const d = readDraft();
    if (!d) {
      try {
        const at = localStorage.getItem(ANSWER_KEY);
        // A day later the answer is long in their inbox, so the form is a form again.
        if (at && Date.now() - Date.parse(at) < 86_400_000) {
          setAnswerAt(at);
          setTelegram(localStorage.getItem(TELEGRAM_KEY));
          setDone("sent");
        }
      } catch {
        // No storage: show the form.
      }
      return;
    }
    setF({ ...EMPTY, ...d.f, answers: { ...EMPTY.answers, ...d.f.answers } });
    setId(d.id);
    setStep(Math.min(Math.max(d.step, 1), 3));
  }, []);
  useEffect(() => {
    try {
      if (done) {
        localStorage.removeItem(KEY);
        if (answerAt) localStorage.setItem(ANSWER_KEY, answerAt);
        if (telegram) localStorage.setItem(TELEGRAM_KEY, telegram);
      }
      else if (id) localStorage.setItem(KEY, JSON.stringify({ f, id, step } satisfies Draft));
    } catch {
      // Private mode: the form works, it just cannot remember.
    }
  }, [f, id, step, done, answerAt, telegram]);

  const set = (k: "email" | "name" | "contact" | "referral", v: string) => setF((p) => ({ ...p, [k]: v }));
  const answer = <K extends keyof BatchAnswers>(k: K, v: BatchAnswers[K]) => setF((p) => ({ ...p, answers: { ...p.answers, [k]: v } }));
  const toggleMarket = (m: BatchAnswers["markets"][number]) =>
    answer("markets", f.answers.markets.includes(m) ? f.answers.markets.filter((x) => x !== m) : [...f.answers.markets, m]);

  const go = (n: number) => {
    setErrors({});
    setFailure(null);
    setStep(n);
    top.current?.scrollIntoView({ block: "start" });
  };
  const invalid = (issues: { path: (string | number)[]; message: string }[]) => {
    const next: Record<string, string> = {};
    for (const i of issues) next[String(i.path.at(-1))] ??= i.message;
    setErrors(next);
    requestAnimationFrame(() => document.querySelector("[aria-invalid=true]")?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  async function next(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFailure(null);

    if (step === 0) {
      const parsed = BatchStartSchema.safeParse({ email: f.email, website });
      if (!parsed.success) return invalid(parsed.error.issues);
      setBusy(true);
      const res = await startBatchApplication(parsed.data);
      setBusy(false);
      if (!res.ok) return setFailure("Something went wrong. Try again in a minute.");
      if (res.done) return setDone("already");
      set("email", parsed.data.email);
      setId(res.id);
      return go(1);
    }
    if (step === 1) {
      const you = BatchYouSchema.safeParse(f);
      if (!you.success) return invalid(you.error.issues);
      void saveBatchStep({ id, email: f.email, you: you.data });
      return go(2);
    }
    if (step === 2) {
      const trading = BatchTradingSchema.safeParse(f.answers);
      if (!trading.success) return invalid(trading.error.issues);
      void saveBatchStep({ id, email: f.email, trading: trading.data });
      return go(3);
    }

    const parsed = BatchApplicationSchema.safeParse({ ...f, referral: f.referral.trim() || undefined, website });
    if (!parsed.success) return invalid(parsed.error.issues);
    setBusy(true);
    const res = await submitBatchApplication(parsed.data);
    setBusy(false);
    if (res.ok) {
      setAnswerAt(res.decideAt);
      setTelegram(res.telegram);
      return setDone("sent");
    }
    setFailure(res.error === "reviewed" ? (res.message ?? "This application has already been reviewed.") : "Something went wrong. Try again in a minute.");
  }

  if (done) {
    return (
      <div role="status" className="mx-auto max-w-[480px] text-center">
        <h2 className="text-[clamp(2rem,4vw,2.75rem)] font-semibold leading-[1.02] tracking-[-0.035em]">{done === "sent" ? "Your application is in." : "You already applied."}</h2>
        {done === "sent" && answerAt ? (
          <AnswerTimer to={answerAt} />
        ) : (
          <p className="mt-4 text-[17px] leading-[1.55] text-tv-graphite">Your answer comes by email.</p>
        )}
        {telegram && (
          <a href={telegram} target="_blank" rel="noopener noreferrer" className={cn(primary, "mt-8")}>
            Get it on Telegram too <span aria-hidden>&rarr;</span>
          </a>
        )}
      </div>
    );
  }

  return (
    <form ref={top} onSubmit={next} noValidate className="mx-auto max-w-[480px] scroll-mt-10">
      <div className="flex h-9 items-center gap-4">
        {step > 0 && (
          <button type="button" onClick={() => go(step - 1)} aria-label="Back" className="-ml-2 grid h-9 w-9 place-items-center rounded-full text-[18px] text-tv-graphite hover:bg-tv-shadow hover:text-tv-ink">
            &larr;
          </button>
        )}
        <div className="flex flex-1 gap-1.5" aria-hidden>
          {TITLES.map((t, i) => (
            <span key={t} className={cn("h-[3px] flex-1 rounded-full", i <= step ? "bg-tv-ink" : "bg-tv-stone")} />
          ))}
        </div>
        <span className="text-[13px] tabular-nums text-tv-mute">{step + 1} / {TITLES.length}</span>
      </div>
      <h2 className="mb-8 mt-8 text-[clamp(2rem,4vw,2.75rem)] font-semibold leading-[1.02] tracking-[-0.035em]">{TITLES[step]}</h2>

      <div className="space-y-7">
        {step === 0 && (
          <Field id="email" label="Email" error={errors.email}>
            <input id="email" type="email" className={cn(input, "h-12")} value={f.email} onChange={(e) => set("email", e.target.value)} aria-invalid={!!errors.email} autoComplete="email" placeholder="you@domain.com" />
          </Field>
        )}
        {step === 1 && (
          <>
            <Field id="name" label="Name" error={errors.name}>
              <input id="name" className={cn(input, "h-12")} value={f.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!errors.name} autoComplete="name" />
            </Field>
            <Field id="contact" label="Telegram" hint="Where we reach you if you get a seat." error={errors.contact}>
              <input id="contact" className={cn(input, "h-12")} value={f.contact} onChange={(e) => set("contact", e.target.value)} aria-invalid={!!errors.contact} autoComplete="off" autoCapitalize="none" placeholder="@yourname" />
            </Field>
          </>
        )}
        {step === 2 && (
          <>
            <Choices label="How long have you traded?" error={errors.experience} options={EXPERIENCE} isOn={(v) => f.answers.experience === v} onPick={(v) => answer("experience", v as BatchAnswers["experience"])} />
            <Choices label="Which markets?" hint="Pick all that apply." error={errors.markets} options={MARKETS} isOn={(v) => f.answers.markets.includes(v as never)} onPick={(v) => toggleMarket(v as BatchAnswers["markets"][number])} multi />
            <Choices label="Where is your live account?" error={errors.broker} options={BROKERS} isOn={(v) => f.answers.broker === v} onPick={(v) => answer("broker", v as BatchAnswers["broker"])} />
          </>
        )}
        {step === 3 && (
          <>
            <Field id="goal" label="Why should one of the 50 seats be yours?" hint="Where your trading is now, and what you want to change. We read every answer." error={errors.goal}>
              <textarea id="goal" rows={7} maxLength={1500} className={cn(input, "py-3 leading-[1.5]")} value={f.answers.goal} onChange={(e) => answer("goal", e.target.value)} aria-invalid={!!errors.goal} />
            </Field>
            <Field id="referral" label="Referral code (optional)" error={errors.referral}>
              <input id="referral" className={cn(input, "h-12 uppercase")} value={f.referral} onChange={(e) => set("referral", e.target.value)} aria-invalid={!!errors.referral} autoComplete="off" autoCapitalize="characters" />
            </Field>
          </>
        )}
      </div>

      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" value={website} onChange={(e) => setWebsite(e.target.value)} />

      <button type="submit" disabled={busy} className={cn(primary, "mt-9")}>
        {step === 3 ? (busy ? "Sending" : "Submit application") : busy ? "Saving" : "Continue"} <span aria-hidden>&rarr;</span>
      </button>
      {failure && <p className={cn(errCls, "mt-4")} role="alert">{failure}</p>}
    </form>
  );
}

/** Counts down to the moment their answer is emailed. */
function AnswerTimer({ to }: { to: string }) {
  const [left, setLeft] = useState(() => Math.max(0, Date.parse(to) - Date.now()));
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, Date.parse(to) - Date.now())), 1000);
    return () => clearInterval(t);
  }, [to]);
  const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
  if (!left) return <p className="mt-4 text-[17px] leading-[1.55] text-tv-graphite">Your answer is on its way. Check your email, spam too.</p>;
  return (
    <>
      <p role="timer" aria-label="Time until your answer" className="mt-8 text-[clamp(3.5rem,14vw,5.5rem)] font-semibold leading-none tracking-[-0.05em] tabular-nums">
        {pad(left / 3600_000)}:{pad((left / 60_000) % 60)}:{pad((left / 1000) % 60)}
      </p>
      <p className="mt-5 text-[17px] leading-[1.55] text-tv-graphite">until we email you whether you get a seat.</p>
    </>
  );
}

export function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className={labelCls}>{label}</label>
      {children}
      {error ? <p className={errCls}>{error}</p> : hint && <p className={hintCls}>{hint}</p>}
    </div>
  );
}

export function Choices({
  label,
  hint,
  error,
  options,
  isOn,
  onPick,
  multi,
}: {
  label: string;
  hint?: string;
  error?: string;
  options: readonly { value: string; label: string }[];
  isOn: (v: string) => boolean;
  onPick: (v: string) => void;
  multi?: boolean;
}) {
  return (
    <fieldset aria-invalid={!!error}>
      <legend className={labelCls}>{label}</legend>
      {hint && <p className={hintCls}>{hint}</p>}
      <div role={multi ? "group" : "radiogroup"} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((o) => {
          const on = isOn(o.value);
          return (
            <button
              key={o.value}
              type="button"
              role={multi ? "checkbox" : "radio"}
              aria-checked={on}
              onClick={() => onPick(o.value)}
              className={cn("flex h-11 items-center gap-2.5 rounded-[8px] border px-3.5 text-left text-[15px] transition-colors", on ? "border-tv-ink bg-tv-white" : "border-tv-stone hover:border-tv-graphite")}
            >
              <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-[3px]", on ? "bg-tv-ink" : "border border-tv-mute")} />
              {o.label}
            </button>
          );
        })}
      </div>
      {error && <p className={errCls}>{error}</p>}
    </fieldset>
  );
}
