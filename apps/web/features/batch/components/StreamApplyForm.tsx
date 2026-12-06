"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { API_BASE } from "@/lib/api/client";
import {
  BatchAnswersSchema,
  StreamLeadSchema,
  STREAM_RESULT_TIME,
  type BatchAnswers,
} from "@tradevantage/shared/schema";
import { startStreamLead, submitStreamApplication } from "@/features/batch/actions";
import { BROKERS, Choices, EXPERIENCE, Field, MARKETS, errCls, input } from "./BatchApplyForm";

// TODO(dio): the real profile links.
const INSTAGRAM_URL = "https://www.instagram.com/tradevantage.gg";
const TIKTOK_URL = "https://www.tiktok.com/@tradevantage.gg";

const STEPS = ["You", "Your trading", "Follow"] as const;
type Shot = { url?: string; preview?: string; busy?: boolean; error?: string };
type Answers = Partial<BatchAnswers> & { markets: BatchAnswers["markets"] };

const issues = (e: { issues: { path: (string | number)[]; message: string }[] }) => {
  const out: Record<string, string> = {};
  for (const i of e.issues) out[String(i.path.at(-1))] ??= i.message;
  return out;
};

export function StreamApplyForm() {
  const [step, setStep] = useState(0);
  const [lead, setLead] = useState({ name: "", email: "", telegram: "" });
  const [website, setWebsite] = useState(""); // honeypot
  const [id, setId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Answers>({ markets: [], process: "", goal: "" });
  const [shots, setShots] = useState<{ instagram: Shot; tiktok: Shot }>({ instagram: {}, tiktok: {} });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<{ number: number } | "already" | null>(null);

  const answer = <K extends keyof BatchAnswers>(k: K, v: BatchAnswers[K]) => setAnswers((p) => ({ ...p, [k]: v }));
  const toggleMarket = (m: BatchAnswers["markets"][number]) =>
    answer("markets", answers.markets.includes(m) ? answers.markets.filter((x) => x !== m) : [...answers.markets, m]);
  const go = (n: number) => {
    setErrors({});
    setFailure(null);
    setStep(n);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  async function saveLead() {
    const parsed = StreamLeadSchema.safeParse({ ...lead, website });
    if (!parsed.success) return setErrors(issues(parsed.error));
    setBusy(true);
    const res = await startStreamLead(parsed.data);
    setBusy(false);
    if (!res.ok) return setFailure("Something went wrong. Try again in a minute.");
    if (res.done) return setResult("already");
    setId(res.id);
    go(1);
  }

  function checkAnswers() {
    const parsed = BatchAnswersSchema.safeParse(answers);
    if (!parsed.success) return setErrors(issues(parsed.error));
    go(2);
  }

  async function uploadShot(which: "instagram" | "tiktok", file: File | undefined) {
    if (!file) return;
    setShots((s) => ({ ...s, [which]: { preview: URL.createObjectURL(file), busy: true } }));
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await fetch(`${API_BASE}/batch/stream/upload`, { method: "POST", body: fd });
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as { data: { imageUrl: string } };
      setShots((s) => ({ ...s, [which]: { ...s[which], url: json.data.imageUrl, busy: false } }));
    } catch {
      setShots((s) => ({ ...s, [which]: { error: "Upload failed. Use a PNG or JPG under 5 MB." } }));
    }
  }

  async function submit() {
    if (!id) return go(0);
    const follow = { instagram: shots.instagram.url, tiktok: shots.tiktok.url };
    if (!follow.instagram && !follow.tiktok) return setFailure("Upload a screenshot of you following us.");
    setBusy(true);
    setFailure(null);
    const res = await submitStreamApplication({ id, email: lead.email.trim().toLowerCase(), answers, follow });
    setBusy(false);
    if (res.ok) return setResult({ number: res.number });
    setFailure(res.message ?? "Something went wrong. Try again in a minute.");
  }

  if (result) {
    return (
      <div className="mx-auto max-w-[520px] border-t border-tv-ink pt-10 text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-tv-mute">
          {result === "already" ? "Already received" : `Application #${String(result.number).padStart(4, "0")}`}
        </p>
        <h2 className="mt-4 text-[clamp(1.75rem,3vw,2.25rem)] font-semibold leading-[1.1] tracking-[-0.03em]">
          {result === "already" ? "You already applied." : "Your application is in."}
        </h2>
        <p className="mx-auto mt-4 max-w-[420px] text-[16px] leading-[1.55] text-tv-graphite">
          If you get a seat, you&apos;ll get an email at {STREAM_RESULT_TIME} today.
        </p>
      </div>
    );
  }

  const primary =
    "inline-flex h-12 items-center gap-2 rounded-[10px] bg-tv-ink px-[22px] text-[16px] font-semibold text-tv-paper transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tv-ink focus-visible:ring-offset-2 disabled:opacity-50";

  return (
    <div className="mx-auto max-w-[560px]">
      <ol className="mb-10 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.12em]" aria-label={`Step ${step + 1} of 3`}>
        {STEPS.map((s, i) => (
          <li key={s} className={cn("flex items-center gap-3", i <= step ? "text-tv-ink" : "text-tv-mute")}>
            {i > 0 && <span aria-hidden className={cn("h-px w-6 sm:w-10", i <= step ? "bg-tv-ink" : "bg-tv-stone")} />}
            <span>
              {String(i + 1).padStart(2, "0")} <span className="hidden sm:inline">{s}</span>
            </span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <form onSubmit={(e) => (e.preventDefault(), saveLead())} noValidate className="space-y-7">
          <h2 className="text-[28px] font-semibold tracking-[-0.03em]">You</h2>
          <Field id="name" label="Name" error={errors.name}>
            <input id="name" className={cn(input, "h-12")} value={lead.name} onChange={(e) => setLead({ ...lead, name: e.target.value })} aria-invalid={!!errors.name} autoComplete="name" />
          </Field>
          <Field id="email" label="Email" error={errors.email}>
            <input id="email" type="email" className={cn(input, "h-12")} value={lead.email} onChange={(e) => setLead({ ...lead, email: e.target.value })} aria-invalid={!!errors.email} autoComplete="email" placeholder="you@domain.com" />
          </Field>
          <Field id="telegram" label="Telegram" error={errors.telegram}>
            <input id="telegram" className={cn(input, "h-12")} value={lead.telegram} onChange={(e) => setLead({ ...lead, telegram: e.target.value })} aria-invalid={!!errors.telegram} placeholder="@username" />
          </Field>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" value={website} onChange={(e) => setWebsite(e.target.value)} />
          <div className="border-t border-tv-stone pt-8">
            <button type="submit" disabled={busy} className={primary}>
              {busy ? "Saving" : "Continue"} <span aria-hidden>&rarr;</span>
            </button>
          </div>
        </form>
      )}

      {step === 1 && (
        <div className="space-y-7">
          <h2 className="text-[28px] font-semibold tracking-[-0.03em]">Your trading</h2>
          <Choices label="How long have you traded?" error={errors.experience} options={EXPERIENCE} isOn={(v) => answers.experience === v} onPick={(v) => answer("experience", v as BatchAnswers["experience"])} />
          <Choices label="Which markets?" hint="Pick all that apply." error={errors.markets} options={MARKETS} isOn={(v) => answers.markets.includes(v as never)} onPick={(v) => toggleMarket(v as BatchAnswers["markets"][number])} multi />
          <Choices label="Where is your live account?" error={errors.broker} options={BROKERS} isOn={(v) => answers.broker === v} onPick={(v) => answer("broker", v as BatchAnswers["broker"])} />
          <Field id="process" label="How do you trade today?" hint="Your setup, timeframe and risk per trade. Plain words are fine." error={errors.process}>
            <textarea id="process" rows={5} className={cn(input, "py-3 leading-[1.5]")} value={answers.process} onChange={(e) => answer("process", e.target.value)} aria-invalid={!!errors.process} />
          </Field>
          <Field id="goal" label="What do you want from this batch?" error={errors.goal}>
            <textarea id="goal" rows={4} className={cn(input, "py-3 leading-[1.5]")} value={answers.goal} onChange={(e) => answer("goal", e.target.value)} aria-invalid={!!errors.goal} />
          </Field>
          <div className="flex items-center gap-5 border-t border-tv-stone pt-8">
            <button type="button" onClick={checkAnswers} className={primary}>
              Continue <span aria-hidden>&rarr;</span>
            </button>
            <button type="button" onClick={() => go(0)} className="text-[15px] font-medium text-tv-graphite hover:text-tv-ink">
              Back
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-7">
          <div>
            <h2 className="text-[28px] font-semibold tracking-[-0.03em]">Follow the desk</h2>
            <p className="mt-2 text-[16px] leading-[1.55] text-tv-graphite">Follow us, then upload a screenshot that shows you following.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <ShotTile label="Instagram" href={INSTAGRAM_URL} shot={shots.instagram} onFile={(f) => uploadShot("instagram", f)} />
            <ShotTile label="TikTok" href={TIKTOK_URL} shot={shots.tiktok} onFile={(f) => uploadShot("tiktok", f)} />
          </div>
          <div className="flex items-center gap-5 border-t border-tv-stone pt-8">
            <button type="button" onClick={submit} disabled={busy || shots.instagram.busy || shots.tiktok.busy} className={primary}>
              {busy ? "Sending" : "Submit application"} <span aria-hidden>&rarr;</span>
            </button>
            <button type="button" onClick={() => go(1)} className="text-[15px] font-medium text-tv-graphite hover:text-tv-ink">
              Back
            </button>
          </div>
        </div>
      )}

      {failure && <p className={cn(errCls, "mt-4")} role="alert">{failure}</p>}
    </div>
  );
}

function ShotTile({ label, href, shot, onFile }: { label: string; href: string; shot: Shot; onFile: (f: File | undefined) => void }) {
  const id = `shot-${label.toLowerCase()}`;
  return (
    <div className="rounded-[12px] border border-tv-stone bg-tv-white p-3">
      <div className="flex items-center justify-between px-1 pb-3">
        <span className="text-[15px] font-semibold">{label}</span>
        <a href={href} target="_blank" rel="noopener noreferrer" className="rounded-[8px] bg-tv-ink px-3 py-1.5 text-[13px] font-semibold text-tv-paper hover:opacity-90">
          Follow &#8599;
        </a>
      </div>
      <label htmlFor={id} className="flex aspect-[4/3] cursor-pointer items-center justify-center overflow-hidden rounded-[8px] border border-dashed border-tv-mute/60 text-center hover:border-tv-ink">
        {shot.preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shot.preview} alt={`${label} screenshot`} className={cn("h-full w-full object-cover", shot.busy && "opacity-50")} />
        ) : (
          <span className="px-4 text-[14px] leading-[1.4] text-tv-graphite">
            Upload screenshot
            <span className="mt-1 block font-mono text-[11px] uppercase tracking-[0.1em] text-tv-mute">PNG or JPG</span>
          </span>
        )}
      </label>
      <input id={id} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      <p className={cn("min-h-[20px] px-1 pt-2 text-[13px]", shot.error ? "text-tv-downpaper" : "text-tv-mute")}>
        {shot.error ?? (shot.busy ? "Uploading" : shot.url ? "Uploaded" : "")}
      </p>
    </div>
  );
}
