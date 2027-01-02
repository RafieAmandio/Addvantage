"use client";

import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { API_BASE, getAccessToken } from "@/lib/api/client";
import { BATCH_CURRENT, BATCH_EXPERIENCE_LABELS, BATCH_STARTS, STREAM_BATCH, STREAM_RESULT_TIME, batchIsOpen, type BatchAnswers } from "@tradevantage/shared/schema";

interface Row {
  id: string;
  batch: string;
  email: string;
  name: string;
  contact: string;
  // Empty for stream rows that only finished step 1 (status "started"). Stream rows also carry follow screenshots.
  answers: Partial<BatchAnswers> & { follow?: { instagram?: string; tiktok?: string }; notifiedAt?: string; remindedAt?: string };
  status: string;
  reviewNote: string | null;
  createdAt: string;
}

async function apiFetch<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.message || `API ${res.status}`);
  return json.data as T;
}

const STATUS_STYLES: Record<string, string> = { submitted: "text-brand", accepted: "text-up", waitlisted: "text-white/60", declined: "text-down" };
const btn =
  "inline-flex h-8 items-center rounded-full border border-white/[0.14] px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-raised disabled:opacity-40";
const applied = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

interface WaitRow {
  id: string;
  email: string;
  notifiedAt: string | null;
}

/** The pre-launch waitlist: how many, copy the emails, and one button that emails everyone not yet emailed. */
function Waitlist() {
  const [rows, setRows] = useState<WaitRow[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => apiFetch<WaitRow[]>("/batch/admin/waitlist").then(setRows, (e) => setMsg(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  const pending = rows?.filter((r) => !r.notifiedAt).length ?? 0;
  async function notify() {
    if (!confirm(`Email ${pending} people that applications are open? This sends real emails.`)) return;
    setBusy(true);
    try {
      const r = await apiFetch<{ sent: number; failed: number }>("/batch/admin/waitlist/notify", { method: "POST" });
      setMsg(`Sent ${r.sent}${r.failed ? `, ${r.failed} failed (press again to retry them)` : ""}.`);
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-white/[0.08] px-4 py-4">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium text-white">Waitlist {rows ? rows.length : "..."}</p>
        <p className="text-[13px] text-white/50">
          {pending} not emailed yet. {batchIsOpen() ? "Applications are open." : `The open email unlocks ${BATCH_STARTS}, 00:00 WIB.`}
        </p>
        {msg && <p className="mt-1 text-[13px] text-white/70">{msg}</p>}
      </div>
      <button disabled={!rows?.length} onClick={() => navigator.clipboard.writeText(rows!.map((r) => r.email).join("\n")).then(() => setMsg("Emails copied."))} className={btn}>
        Copy emails
      </button>
      <button disabled={busy || !pending || !batchIsOpen()} onClick={notify} className={cn(btn, "border-brand text-brand")}>
        {busy ? "Sending" : "Email the waitlist"}
      </button>
    </section>
  );
}

/** Where an unfinished application stopped: the step they did not finish. */
const stoppedAt = (r: Row) => (r.answers.experience ? "In your words" : r.name ? "Trading" : "Name and Telegram");

/** How far people get in the application, step by step. */
function Funnel({ rows }: { rows: Row[] }) {
  const all = rows.filter((r) => r.batch === BATCH_CURRENT);
  const sent = all.filter((r) => r.status !== "started");
  const reminded = all.filter((r) => r.answers.remindedAt);
  const steps = [
    ["Email", all.length],
    ["Name and Telegram", all.filter((r) => r.name).length],
    ["Trading", all.filter((r) => r.answers.experience).length],
    ["Submitted", sent.length],
  ] as const;
  return (
    <section className="rounded-xl border border-white/[0.08] px-4 py-4">
      <p className="text-[15px] font-medium text-white">Batch {BATCH_CURRENT} application</p>
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {steps.map(([label, n], i) => {
          const lost = i ? steps[i - 1]![1] - n : 0;
          return (
            <div key={label}>
              <dt className="text-[13px] text-white/50">{label}</dt>
              <dd className="mt-1 text-[24px] font-semibold tabular-nums text-white">{n}</dd>
              <div aria-hidden className="mt-2 h-1 rounded-full bg-white/[0.08]">
                <div className="h-1 rounded-full bg-brand" style={{ width: `${all.length ? (n / all.length) * 100 : 0}%` }} />
              </div>
              {lost > 0 && <dd className="mt-2 text-[13px] text-down">{lost} stopped</dd>}
            </div>
          );
        })}
      </dl>
      <p className="mt-4 text-[13px] text-white/50">
        {reminded.length} reminded, {reminded.filter((r) => r.status !== "started").length} came back and finished.
      </p>
    </section>
  );
}

/** Stream results: one button that emails every accepted stream applicant not emailed yet. */
function StreamResults({ rows, reload }: { rows: Row[]; reload: () => Promise<void> }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const stream = rows.filter((r) => r.batch === STREAM_BATCH);
  const accepted = stream.filter((r) => r.status === "accepted");
  const pending = accepted.filter((r) => !r.answers.notifiedAt).length;
  async function send() {
    if (!confirm(`Email ${pending} accepted people that they got a seat? This sends real emails.`)) return;
    setBusy(true);
    try {
      const r = await apiFetch<{ sent: number; failed: number }>("/batch/admin/stream/notify", { method: "POST" });
      setMsg(`Sent ${r.sent}${r.failed ? `, ${r.failed} failed (press again to retry them)` : ""}.`);
      await reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-white/[0.08] px-4 py-4">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium text-white">Free weekend {stream.filter((r) => r.status !== "started").length} applied</p>
        <p className="text-[13px] text-white/50">
          {accepted.length} accepted, {pending} not emailed yet. Results go out at {STREAM_RESULT_TIME}. Only accepted people get an email.
        </p>
        {msg && <p className="mt-1 text-[13px] text-white/70">{msg}</p>}
      </div>
      <button disabled={busy || !pending} onClick={send} className={cn(btn, "border-brand text-brand")}>
        {busy ? "Sending" : "Send results"}
      </button>
    </section>
  );
}

export default function AdminBatchPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [filter, setFilter] = useState("submitted");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await apiFetch<Row[]>("/batch/admin/applications"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function review(r: Row, status: "accepted" | "waitlisted" | "declined") {
    const note = prompt(`Mark ${r.name || r.email} as ${status}? Optional note for the desk (not sent to the applicant):`);
    if (note === null) return;
    setBusy(r.id);
    try {
      await apiFetch(`/batch/admin/${r.id}/review`, { method: "POST", body: JSON.stringify({ status, note }) });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(null);
    }
  }

  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const visible = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-[13px] text-down">{error}</p>}
      <Funnel rows={rows} />
      <StreamResults rows={rows} reload={load} />
      <Waitlist />
      <div className="flex flex-wrap gap-2">
        {["submitted", "started", "accepted", "waitlisted", "declined", "all"].map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={cn(btn, filter === s && "bg-white !text-[#111214] hover:bg-white")}>
            {s === "submitted" ? "To review" : s === "started" ? "Unfinished" : s[0]!.toUpperCase() + s.slice(1)} {s === "all" ? rows.length : count(s)}
          </button>
        ))}
      </div>

      <ul className="divide-y divide-white/[0.08] rounded-xl border border-white/[0.08]">
        {visible.length === 0 && <li className="px-4 py-10 text-center text-[13px] text-white/40">Nothing here</li>}
        {visible.map((r) => (
          <li key={r.id} className="px-4 py-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button onClick={() => setOpen(open === r.id ? null : r.id)} className="min-w-0 flex-1 text-left">
                <p className="text-[15px] font-medium text-white">{r.name || r.email}</p>
                <p className="truncate text-[13px] text-white/50">
                  {r.name && `${r.email} · ${r.contact} · `}{r.status === "started" ? `Stopped at: ${r.batch === STREAM_BATCH ? "step 2" : stoppedAt(r)}${r.answers.remindedAt ? " · reminded" : ""}` : r.answers.experience ? `${BATCH_EXPERIENCE_LABELS[r.answers.experience]} · ${r.answers.markets?.join(", ")}${r.answers.broker ? ` · ${r.answers.broker}` : ""}` : "Only step 1"}
                </p>
              </button>
              <span className={cn("font-mono text-[12px] uppercase tracking-[0.08em]", STATUS_STYLES[r.status])}>{r.status}{r.answers.notifiedAt ? " · emailed" : ""}</span>
              <span className="text-[12px] text-white/40">{r.batch === STREAM_BATCH ? "Free weekend" : `Batch ${r.batch}`}, {applied(r.createdAt)}</span>
              <div className="flex gap-2">
                <button disabled={busy === r.id} onClick={() => review(r, "accepted")} className={btn}>Accept</button>
                <button disabled={busy === r.id} onClick={() => review(r, "waitlisted")} className={btn}>Waitlist</button>
                <button disabled={busy === r.id} onClick={() => review(r, "declined")} className={btn}>Decline</button>
              </div>
            </div>
            {open === r.id && (
              <dl className="mt-4 grid gap-4 text-[14px] leading-[1.55] text-white/80 md:grid-cols-2">
                {r.answers.process && (<div>
                  <dt className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/40">How they trade</dt>
                  <dd className="mt-1 whitespace-pre-wrap">{r.answers.process}</dd>
                </div>)}
                {r.answers.goal && (<div>
                  <dt className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/40">What they want</dt>
                  <dd className="mt-1 whitespace-pre-wrap">{r.answers.goal}</dd>
                </div>)}
                {r.answers.follow && (
                  <div className="flex flex-wrap gap-3 md:col-span-2">
                    {(["instagram", "tiktok"] as const).map((k) =>
                      r.answers.follow?.[k] ? (
                        <a key={k} href={r.answers.follow[k]} target="_blank" rel="noopener noreferrer" className="block">
                          <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/40">{k}</span>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={r.answers.follow[k]} alt={`${k} follow screenshot`} className="mt-1 h-48 w-auto rounded-lg border border-white/10" />
                        </a>
                      ) : null,
                    )}
                  </div>
                )}
                {r.reviewNote && <p className="text-[13px] text-white/50 md:col-span-2">Note: {r.reviewNote}</p>}
              </dl>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
