"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { API_BASE } from "@/lib/api/client";
import {
  StreamAnswersSchema,
  StreamLeadSchema,
  STREAM_RESULT_TIME,
  type BatchAnswers,
} from "@tradevantage/shared/schema";
import { startStreamLead, submitStreamApplication } from "@/features/batch/actions";
import { Choices, EXPERIENCE, Field, MARKETS, errCls, input } from "./BatchApplyForm";

const INSTAGRAM_URL = "https://www.instagram.com/tradevantage.gg";
const TIKTOK_URL = "https://www.tiktok.com/@tradevantage.gg";

const STEPS = ["You", "Your trading", "Follow"] as const;
type Shot = { url?: string; preview?: string; busy?: boolean; error?: string };
type Answers = Pick<Partial<BatchAnswers>, "experience"> & { markets: BatchAnswers["markets"] };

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
  const [answers, setAnswers] = useState<Answers>({ markets: [] });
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
    const parsed = StreamAnswersSchema.safeParse(answers);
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

  const primary =
    "inline-flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-tv-ink px-[22px] text-[16px] font-semibold text-tv-paper transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tv-ink focus-visible:ring-offset-2 disabled:opacity-50 sm:w-auto";

  if (result) {
    return (
      <div className="w-full max-w-[480px] pt-4 lg:pt-10">
        <SeatScene />
        <h2 className="mt-10 text-[clamp(2rem,4vw,2.75rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
          {result === "already" ? "You already applied." : "You\u2019re in the running."}
        </h2>
        <p className="mt-4 text-[17px] leading-[1.55] text-tv-graphite">
          If you get a seat, you&apos;ll get an email at {STREAM_RESULT_TIME} today. Keep watching the stream.
        </p>
      </div>
    );
  }

  const HEAD = [
    { title: "Who are you?", sub: `Results by email at ${STREAM_RESULT_TIME} today.` },
    { title: "How do you trade?", sub: "Two quick ones." },
    { title: "Follow the desk.", sub: "Follow us on one or both, then upload a screenshot that shows you following." },
  ][step]!;

  return (
    <div className="w-full max-w-[480px]">
      <div className="flex h-9 items-center gap-4">
        {step > 0 ? (
          <button type="button" onClick={() => go(step - 1)} aria-label="Back" className="-ml-2 grid h-9 w-9 place-items-center rounded-full text-[18px] text-tv-graphite hover:bg-tv-paper hover:text-tv-ink">
            &larr;
          </button>
        ) : null}
        <div className="flex flex-1 gap-1.5" aria-hidden>
          {STEPS.map((s, i) => (
            <span key={s} className={cn("h-[3px] flex-1 rounded-full", i <= step ? "bg-tv-ink" : "bg-tv-stone")} />
          ))}
        </div>
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-tv-mute">{step + 1} / 3</span>
      </div>

      <div className="mb-9 mt-9">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-tv-mute">{STEPS[step]}</p>
        <h2 className="mt-3 text-[clamp(2rem,4vw,2.75rem)] font-semibold leading-[1.02] tracking-[-0.035em]">{HEAD.title}</h2>
        <p className="mt-3 text-[16px] leading-[1.55] text-tv-graphite">{HEAD.sub}</p>
      </div>

      {step === 0 && (
        <form onSubmit={(e) => (e.preventDefault(), saveLead())} noValidate className="space-y-6">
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
          <div className="pt-3">
            <button type="submit" disabled={busy} className={primary}>
              {busy ? "Saving" : "Continue"} <span aria-hidden>&rarr;</span>
            </button>
          </div>
        </form>
      )}

      {step === 1 && (
        <div className="space-y-8">
          <Choices label="How long have you traded?" error={errors.experience} options={EXPERIENCE} isOn={(v) => answers.experience === v} onPick={(v) => answer("experience", v as BatchAnswers["experience"])} />
          <Choices label="Which markets?" hint="Pick all that apply." error={errors.markets} options={MARKETS} isOn={(v) => answers.markets.includes(v as never)} onPick={(v) => toggleMarket(v as BatchAnswers["markets"][number])} multi />
          <div className="pt-1">
            <button type="button" onClick={checkAnswers} className={primary}>
              Continue <span aria-hidden>&rarr;</span>
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6">
          <div className="divide-y divide-tv-stone rounded-[14px] border border-tv-stone">
            <ShotRow label="Instagram" href={INSTAGRAM_URL} shot={shots.instagram} onFile={(f) => uploadShot("instagram", f)} />
            <ShotRow label="TikTok" href={TIKTOK_URL} shot={shots.tiktok} onFile={(f) => uploadShot("tiktok", f)} />
          </div>
          <div className="pt-1">
            <button type="button" onClick={submit} disabled={busy || shots.instagram.busy || shots.tiktok.busy} className={primary}>
              {busy ? "Sending" : "Submit application"} <span aria-hidden>&rarr;</span>
            </button>
          </div>
        </div>
      )}

      {failure && <p className={cn(errCls, "mt-4")} role="alert">{failure}</p>}
    </div>
  );
}

function ShotRow({ label, href, shot, onFile }: { label: string; href: string; shot: Shot; onFile: (f: File | undefined) => void }) {
  const id = `shot-${label.toLowerCase()}`;
  const status = shot.error ?? (shot.busy ? "Uploading" : shot.url ? "Screenshot uploaded" : "Upload a screenshot");
  return (
    <div className="flex items-center gap-4 p-3 pr-4">
      <label htmlFor={id} className={cn("grid h-[72px] w-[72px] shrink-0 cursor-pointer place-items-center overflow-hidden rounded-[10px] bg-tv-paper hover:ring-1 hover:ring-tv-ink", !shot.preview && "border border-dashed border-tv-mute/60")}>
        {shot.preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shot.preview} alt={`${label} screenshot`} className={cn("h-full w-full object-cover object-top", shot.busy && "opacity-50")} />
        ) : (
          <span aria-hidden className="text-[22px] leading-none text-tv-mute">+</span>
        )}
      </label>
      <input id={id} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      <div className="min-w-0 flex-1">
        <p className="text-[16px] font-semibold">{label}</p>
        <p className="truncate text-[13px] text-tv-mute">@tradevantage.gg</p>
        <label htmlFor={id} className={cn("mt-1 inline-block cursor-pointer text-[13px] font-medium", shot.error ? "text-tv-downpaper" : shot.url ? "text-tv-ink" : "text-tv-graphite hover:text-tv-ink")}>
          {shot.url && <span aria-hidden>&#10003; </span>}
          {status}
        </label>
      </div>
      <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 shrink-0 items-center rounded-[8px] bg-tv-ink px-3.5 text-[13px] font-semibold text-tv-paper hover:opacity-90">
        Follow &#8599;
      </a>
    </div>
  );
}

// Done-screen illustration: an isometric desk with an empty yellow seat facing you.
// Each box shows three faces in flat light/mid/dark bands with an ink outline.
type Pal = readonly [string, string, string]; // top, left (+y), right (+x)
const PAPER: Pal = ["#F4F3EF", "#DCDAD3", "#B9B7B0"];
const FLOOR: Pal = ["#E9E7E1", "#CFCDC6", "#B0AEA7"];
const SCREEN: Pal = ["#5D5F64", "#111214", "#3A3C40"];
const GOLD: Pal = ["#FFE87A", "#FFD400", "#D9B400"];
const iso = (x: number, y: number, z: number) => [(x - y) * 0.866, (x + y) * 0.5 - z] as const;
const pts = (a: (readonly [number, number, number])[]) => a.map(([x, y, z]) => iso(x, y, z).map((n) => n.toFixed(1)).join(",")).join(" ");
function Box({ x, y, z, w, d, h, c }: { x: number; y: number; z: number; w: number; d: number; h: number; c: Pal }) {
  const t = z + h, X = x + w, Y = y + d;
  const line = { stroke: "#111214", strokeWidth: 1.4, strokeLinejoin: "round" as const };
  return (
    <g {...line}>
      <polygon points={pts([[x, Y, z], [X, Y, z], [X, Y, t], [x, Y, t]])} fill={c[1]} />
      <polygon points={pts([[X, y, z], [X, Y, z], [X, Y, t], [X, y, t]])} fill={c[2]} />
      <polygon points={pts([[x, y, t], [X, y, t], [X, Y, t], [x, Y, t]])} fill={c[0]} />
    </g>
  );
}
function SeatScene() {
  // The chart on the monitor face (plane y = 31): [x, z] points.
  const chart: [number, number][] = [[39, 57], [46, 59], [52, 58], [58, 64], [63, 62], [69, 70], [74, 68], [78, 76]];
  return (
    <svg viewBox="-110 -58 220 190" className="w-full max-w-[360px]" role="img" aria-label="An empty seat at the desk">
      <Box x={0} y={0} z={-6} w={120} d={120} h={6} c={FLOOR} />
      {[[22, 22], [86, 22], [22, 52], [86, 52]].map(([lx, ly]) => (
        <Box key={`${lx}${ly}`} x={lx!} y={ly!} z={0} w={3} d={3} h={40} c={PAPER} />
      ))}
      <Box x={18} y={18} z={40} w={74} d={40} h={4} c={PAPER} />
      <Box x={55} y={22} z={44} w={6} d={6} h={10} c={SCREEN} />
      <Box x={34} y={28} z={52} w={48} d={3} h={30} c={SCREEN} />
      <polyline points={pts(chart.map(([cx, cz]) => [cx, 31, cz] as const))} fill="none" stroke="#FFD400" strokeWidth="2" strokeLinejoin="round" />
      {[[50, 68], [72, 68], [50, 88], [72, 88]].map(([lx, ly]) => (
        <Box key={`c${lx}${ly}`} x={lx!} y={ly!} z={0} w={3} d={3} h={22} c={GOLD} />
      ))}
      <Box x={48} y={66} z={22} w={28} d={4} h={34} c={GOLD} />
      <Box x={48} y={66} z={22} w={28} d={26} h={5} c={GOLD} />
    </svg>
  );
}
