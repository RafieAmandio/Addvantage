"use client";

import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { API_BASE, getAccessToken } from "@/lib/api/client";
import { BATCH_CURRENT, BATCH_EXPERIENCE_LABELS, BATCH_RACE, BATCH_SEATS, BATCH_STARTS, STREAM_BATCH, STREAM_RESULT_TIME, batchIsOpen, type BatchAnswers, type BingxSteps } from "@tradevantage/shared/schema";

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
  decideAt: string | null;
  payBy: string | null;
  payUsdt: string | null;
  payIdr: number | null;
  paymentMethod: string | null;
  receiptPath: string | null;
  referralCode: string | null;
  referralPercent: number;
  seatNo: number | null;
  bingxUid: string | null;
  bingxSteps: BingxSteps | null;
  bingxDoneAt: string | null;
  telegramChatId: string | null;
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

const STATUS_STYLES: Record<string, string> = { submitted: "text-brand", accepted: "text-up", paid: "text-up", expired: "text-down", waitlisted: "text-white/60", declined: "text-down" };
const btn =
  "inline-flex h-8 items-center rounded-full border border-white/[0.14] px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-raised disabled:opacity-40";
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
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

/** Seats held and paid, out of the real limit. */
function Seats({ rows }: { rows: Row[] }) {
  const n = (s: string) => rows.filter((r) => r.batch === BATCH_CURRENT && r.status === s).length;
  const paid = n("paid");
  const held = n("accepted");
  return (
    <section className="rounded-xl border border-white/[0.08] px-4 py-4">
      <p className="text-[15px] font-medium text-white">
        {paid + held} of {BATCH_SEATS} seats taken
      </p>
      <div aria-hidden className="mt-3 flex h-2 overflow-hidden rounded-full bg-white/[0.08]">
        <div className="bg-brand" style={{ width: `${(paid / BATCH_SEATS) * 100}%` }} />
        <div className="bg-white/40" style={{ width: `${(held / BATCH_SEATS) * 100}%` }} />
      </div>
      <p className="mt-3 text-[13px] text-white/50">
        {paid} paid, {held} waiting for payment, {n("submitted")} waiting for an answer, {n("waitlisted")} in line, {n("expired")} ran out of time.
      </p>
    </section>
  );
}

/** The BingX race, fastest first: who gets the money, and who is still on the way. */
function Race({ rows }: { rows: Row[] }) {
  const all = rows.filter((r) => r.batch === BATCH_CURRENT && r.bingxUid && (r.status === "paid" || r.bingxDoneAt));
  const done = all.filter((r) => r.bingxDoneAt).sort((a, b) => a.bingxDoneAt!.localeCompare(b.bingxDoneAt!));
  return (
    <section className="rounded-xl border border-white/[0.08] px-4 py-4">
      <p className="text-[15px] font-medium text-white">BingX race: {Math.min(done.length, BATCH_RACE.winners)} of {BATCH_RACE.winners} finished</p>
      <p className="text-[13px] text-white/50">{all.length - done.length} paid seats still on the way. Each of the first {BATCH_RACE.winners} gets ${BATCH_RACE.prize}.</p>
      {done.length > 0 && (
        <ol className="mt-3 divide-y divide-white/[0.08]">
          {done.slice(0, BATCH_RACE.winners).map((r, i) => (
            <li key={r.id} className="flex flex-wrap gap-x-4 py-2.5 text-[14px] text-white">
              <span className="w-5 tabular-nums text-brand">{i + 1}</span>
              <span className="font-medium">{r.name}</span>
              <span className="flex-1 text-white/50">{r.contact}, UID {r.bingxUid}</span>
              <span className="text-white/50">{when(r.bingxDoneAt!)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
/** What BingX last said about someone, in a few words. */
const bingxLine = (r: Row) => {
  const s = r.bingxSteps;
  if (r.bingxDoneAt) return "finished";
  if (!s) return "not checked";
  return s.ours ? `${s.kyc ? "KYC done" : "no KYC"}, $${s.deposit.toLocaleString("en-US")} deposited, ${s.traded ? "traded" : "no trade"}` : "not under us";
};

interface Referral {
  code: string;
  owner: string;
  percent: number;
  active: boolean;
}

/** Referral codes: a discount, and first in line once the batch is full. Saving an existing code changes it. */
function Referrals({ rows }: { rows: Row[] }) {
  const [codes, setCodes] = useState<Referral[]>([]);
  const [f, setF] = useState({ code: "", owner: "", percent: "10" });
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => apiFetch<Referral[]>("/batch/admin/referrals").then(setCodes, (e) => setMsg(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);
  const save = (r: { code: string; owner: string; percent: number | string; active: boolean }) =>
    apiFetch("/batch/admin/referrals", { method: "POST", body: JSON.stringify(r) }).then(
      () => {
        setMsg(null);
        return load();
      },
      (e) => setMsg(e.message),
    );
  const field = "h-10 w-full rounded-lg border border-white/[0.14] bg-transparent px-3 text-[16px] text-white placeholder:text-white/40 md:text-[14px]";
  return (
    <section className="rounded-xl border border-white/[0.08] px-4 py-4">
      <p className="text-[15px] font-medium text-white">Referral codes</p>
      <form
        className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_6.5rem_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          save({ ...f, active: true }).then(() => setF({ code: "", owner: "", percent: f.percent }));
        }}
      >
        <input required aria-label="Code" placeholder="Code" className={cn(field, "uppercase")} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
        <input required aria-label="Whose code" placeholder="Whose code" className={field} value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} />
        <label className="relative">
          <input required aria-label="Percent off" type="number" min={1} max={90} className={cn(field, "pr-14")} value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} />
          <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-white/50">% off</span>
        </label>
        <button className={cn(btn, "h-10 justify-center border-brand text-brand")}>Add code</button>
      </form>
      {msg && <p role="alert" className="mt-2 text-[13px] text-down">{msg}</p>}
      <ul className="mt-3 divide-y divide-white/[0.08]">
        {codes.map((c) => {
          const used = rows.filter((r) => r.referralCode === c.code);
          return (
            <li key={c.code} className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-[14px] text-white", !c.active && "opacity-50")}>
              <span className="font-medium">{c.code}</span>
              <span className="flex-1 text-white/50">
                {c.owner}, {c.percent}% off, {used.length} applied, {used.filter((r) => r.status === "paid").length} paid
              </span>
              <button onClick={() => save({ ...c, active: !c.active })} className={btn}>{c.active ? "Turn off" : "Turn on"}</button>
            </li>
          );
        })}
      </ul>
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
    const seat = status === "accepted" && r.batch === BATCH_CURRENT;
    const note = prompt(`${seat ? `Give ${r.name || r.email} a seat now? This emails them the payment link.` : status === "waitlisted" && r.batch === BATCH_CURRENT ? `Put ${r.name || r.email} in line? They get a seat, and the email, as soon as one is free.` : `Mark ${r.name || r.email} as ${status}? Nothing is sent to them.`} Optional note for the desk:`);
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

  async function act(r: Row, path: string, ask: string, body?: object) {
    if (!confirm(ask)) return;
    setBusy(r.id);
    setError(null);
    try {
      await apiFetch(`/batch/admin/${r.id}/${path}`, { method: "POST", body: JSON.stringify(body ?? {}) });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(null);
    }
  }
  async function receipt(r: Row) {
    // Opened first, so the browser does not block it as a popup.
    const tab = window.open("", "_blank");
    try {
      const { url } = await apiFetch<{ url: string }>(`/batch/admin/${r.id}/receipt`);
      if (tab) tab.location.href = url;
    } catch (e) {
      tab?.close();
      setError(e instanceof Error ? e.message : "Request failed");
    }
  }

  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const visible = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-[13px] text-down">{error}</p>}
      <Seats rows={rows} />
      <Funnel rows={rows} />
      <Race rows={rows} />
      <Referrals rows={rows} />
      <StreamResults rows={rows} reload={load} />
      <Waitlist />
      <div className="flex flex-wrap gap-2">
        {["submitted", "accepted", "paid", "waitlisted", "expired", "started", "declined", "all"].map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={cn(btn, filter === s && "bg-white !text-[#111214] hover:bg-white")}>
            {s === "submitted" ? "Waiting for answer" : s === "accepted" ? "Waiting for payment" : s === "waitlisted" ? "In line" : s === "expired" ? "Ran out of time" : s === "started" ? "Unfinished" : s[0]!.toUpperCase() + s.slice(1)} {s === "all" ? rows.length : count(s)}
          </button>
        ))}
      </div>

      <ul className="divide-y divide-white/[0.08] rounded-xl border border-white/[0.08]">
        {visible.length === 0 && <li className="px-4 py-10 text-center text-[13px] text-white/40">Nothing here</li>}
        {visible.map((r) => (
          <li key={r.id} className="px-4 py-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button onClick={() => setOpen(open === r.id ? null : r.id)} className="min-w-[min(100%,300px)] flex-1 text-left">
                <p className="text-[15px] font-medium text-white">{r.name || r.email}</p>
                <p className="truncate text-[13px] text-white/50">
                  {r.name && `${r.email} · ${r.contact} · `}{r.status === "started" ? `Stopped at: ${r.batch === STREAM_BATCH ? "step 2" : stoppedAt(r)}${r.answers.remindedAt ? " · reminded" : ""}` : r.answers.experience ? `${BATCH_EXPERIENCE_LABELS[r.answers.experience]} · ${r.answers.markets?.join(", ")}${r.answers.broker ? ` · ${r.answers.broker}` : ""}` : "Only step 1"}
                </p>
                {(r.referralCode || r.payBy || r.bingxUid || r.telegramChatId || (r.decideAt && r.status === "submitted")) && (
                  <p className="text-[13px] text-white/50">
                    {[
                      r.seatNo && `Seat ${r.seatNo}`,
                      r.referralCode && `Referral ${r.referralCode}, ${r.referralPercent}% off`,
                      r.status === "submitted" && r.decideAt && `Answer goes out ${when(r.decideAt)}`,
                      r.status === "accepted" && r.payBy && `${r.receiptPath ? "BCA receipt to check" : `Pays by ${when(r.payBy)}`}, ${Number(r.payUsdt).toFixed(2)} USDT or Rp ${r.payIdr?.toLocaleString("en-US")}`,
                      r.status === "paid" && `Paid by ${r.paymentMethod?.toUpperCase()}`,
                      r.bingxUid && `BingX ${r.bingxUid}, ${bingxLine(r)}`,
                      r.telegramChatId && "on Telegram",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </button>
              <span className={cn("font-mono text-[12px] uppercase tracking-[0.08em]", STATUS_STYLES[r.status])}>{r.status}{r.answers.notifiedAt ? " · emailed" : ""}</span>
              <span className="text-[12px] text-white/40">{r.batch === STREAM_BATCH ? "Free weekend" : `Batch ${r.batch}`}, {applied(r.createdAt)}</span>
              <div className="flex flex-wrap gap-2">
                {r.bingxUid && r.status === "paid" && (
                  <button disabled={busy === r.id} onClick={() => act(r, "bingx", r.bingxDoneAt ? `Take ${r.name} out of the finished list? Their place goes to the next one.` : `Did ${r.name} do all three on BingX (KYC, $${BATCH_RACE.deposit} deposit, one trade) under TradeVantage? This gives them the next place.`, { done: !r.bingxDoneAt })} className={btn}>{r.bingxDoneAt ? "Undo BingX" : "BingX done"}</button>
                )}
                {r.receiptPath && <button onClick={() => receipt(r)} className={btn}>See receipt</button>}
                {(r.status === "accepted" || r.status === "expired") && r.payBy && (
                  <button disabled={busy === r.id} onClick={() => act(r, "confirm-payment", `Confirm that ${r.name} paid? This emails them that they are in.`, { method: r.receiptPath ? "bca" : "usdt" })} className={cn(btn, "border-brand text-brand")}>Confirm payment</button>
                )}
                {r.status === "accepted" && r.receiptPath && (
                  <button disabled={busy === r.id} onClick={() => act(r, "reject-receipt", `Reject ${r.name}'s receipt? They get at least one more day to pay. Nothing is sent, so message them.`)} className={btn}>Reject receipt</button>
                )}
                {r.status === "paid" ? null : (<>
                <button disabled={busy === r.id || (r.status === "accepted" && !!r.payBy)} onClick={() => review(r, "accepted")} className={btn}>Accept</button>
                <button disabled={busy === r.id} onClick={() => review(r, "waitlisted")} className={btn}>Waitlist</button>
                <button disabled={busy === r.id} onClick={() => review(r, "declined")} className={btn}>Decline</button>
                </>)}
              </div>
            </div>
            {open === r.id && (
              <dl className="mt-4 grid gap-4 text-[14px] leading-[1.55] text-white/80 md:grid-cols-2">
                {r.answers.process && (<div>
                  <dt className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/40">How they trade</dt>
                  <dd className="mt-1 whitespace-pre-wrap">{r.answers.process}</dd>
                </div>)}
                {r.answers.goal && (<div>
                  <dt className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/40">{r.answers.process ? "What they want" : "Why they want a seat"}</dt>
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
