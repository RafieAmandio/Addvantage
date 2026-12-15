"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import {
  BATCH_EXPERIENCE,
  BATCH_EXPERIENCE_LABELS,
  BatchApplicationSchema,
  type BatchAnswers,
} from "@tradevantage/shared/schema";
import { submitBatchApplication } from "@/features/batch/actions";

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

type Form = { email: string; name: string; contact: string; answers: Partial<BatchAnswers> & { markets: BatchAnswers["markets"] } };

export function BatchApplyForm() {
  const [f, setF] = useState<Form>({ email: "", name: "", contact: "", answers: { markets: [], process: "", goal: "" } });
  const [website, setWebsite] = useState(""); // honeypot
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [failure, setFailure] = useState<string | null>(null);

  const set = (k: "email" | "name" | "contact", v: string) => setF((p) => ({ ...p, [k]: v }));
  const answer = <K extends keyof BatchAnswers>(k: K, v: BatchAnswers[K]) => setF((p) => ({ ...p, answers: { ...p.answers, [k]: v } }));
  const toggleMarket = (m: BatchAnswers["markets"][number]) =>
    answer("markets", f.answers.markets.includes(m) ? f.answers.markets.filter((x) => x !== m) : [...f.answers.markets, m]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailure(null);
    const payload = { ...f, website };
    const parsed = BatchApplicationSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[i.path.at(-1) as string] ??= i.message;
      setErrors(next);
      requestAnimationFrame(() => document.querySelector("[aria-invalid=true]")?.scrollIntoView({ behavior: "smooth", block: "center" }));
      return;
    }
    setErrors({});
    setState("sending");
    const res = await submitBatchApplication(parsed.data);
    if (res.ok) return setState("done");
    setState("idle");
    setFailure(res.error === "reviewed" ? (res.message ?? "This application has already been reviewed.") : "Something went wrong. Try again in a minute.");
  }

  if (state === "done") {
    return (
      <div className="mx-auto max-w-[640px] border-t border-tv-ink pt-10 text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-tv-mute">Received</p>
        <h2 className="mt-4 text-[clamp(1.75rem,3vw,2.25rem)] font-semibold leading-[1.1] tracking-[-0.03em]">Your application is in.</h2>
        <p className="mx-auto mt-4 max-w-[440px] text-[16px] leading-[1.55] text-tv-graphite">
          The desk reads every application. If you get a seat, we&apos;ll reach you at {f.contact}.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-[640px]">
      <Section n="01" title="You">
        <Field id="name" label="Name" error={errors.name}>
          <input id="name" className={cn(input, "h-12")} value={f.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!errors.name} autoComplete="name" />
        </Field>
        <Field id="email" label="Email" error={errors.email}>
          <input id="email" type="email" className={cn(input, "h-12")} value={f.email} onChange={(e) => set("email", e.target.value)} aria-invalid={!!errors.email} autoComplete="email" placeholder="you@domain.com" />
        </Field>
        <Field id="contact" label="Telegram" hint="Your handle, like @yourname. Where we reach you if you get a seat." error={errors.contact}>
          <input id="contact" className={cn(input, "h-12")} value={f.contact} onChange={(e) => set("contact", e.target.value)} aria-invalid={!!errors.contact} autoComplete="off" placeholder="@yourname" />
        </Field>
      </Section>

      <Section n="02" title="Your trading">
        <Choices label="How long have you traded?" error={errors.experience} options={EXPERIENCE} isOn={(v) => f.answers.experience === v} onPick={(v) => answer("experience", v as BatchAnswers["experience"])} />
        <Choices label="Which markets?" hint="Pick all that apply." error={errors.markets} options={MARKETS} isOn={(v) => f.answers.markets.includes(v as never)} onPick={(v) => toggleMarket(v as BatchAnswers["markets"][number])} multi />
        <Choices label="Where is your live account?" error={errors.broker} options={BROKERS} isOn={(v) => f.answers.broker === v} onPick={(v) => answer("broker", v as BatchAnswers["broker"])} />
      </Section>

      <Section n="03" title="In your words">
        <Field id="process" label="How do you trade today?" hint="Your setup, timeframe and risk per trade. Plain words are fine." error={errors.process}>
          <textarea id="process" rows={5} className={cn(input, "py-3 leading-[1.5]")} value={f.answers.process} onChange={(e) => answer("process", e.target.value)} aria-invalid={!!errors.process} />
        </Field>
        <Field id="goal" label="What do you want from this batch?" error={errors.goal}>
          <textarea id="goal" rows={4} className={cn(input, "py-3 leading-[1.5]")} value={f.answers.goal} onChange={(e) => answer("goal", e.target.value)} aria-invalid={!!errors.goal} />
        </Field>
      </Section>

      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" value={website} onChange={(e) => setWebsite(e.target.value)} />

      <div className="mt-10 border-t border-tv-stone pt-8">
        <button
          type="submit"
          disabled={state === "sending"}
          className="inline-flex h-12 items-center gap-2 rounded-[10px] bg-tv-ink px-[22px] text-[16px] font-semibold text-tv-paper transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tv-ink focus-visible:ring-offset-2 disabled:opacity-50"
        >
          {state === "sending" ? "Sending" : "Submit application"} <span aria-hidden>&rarr;</span>
        </button>
        {failure && <p className={cn(errCls, "mt-3")} role="alert">{failure}</p>}
      </div>
    </form>
  );
}

function Section({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-tv-ink pb-10 pt-6">
      <div className="mb-7 flex items-baseline gap-4">
        <span className="font-mono text-[11px] tracking-[0.1em] text-tv-mute">{n}</span>
        <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{title}</h2>
      </div>
      <div className="space-y-7">{children}</div>
    </section>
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
