"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { API_BASE } from "@/lib/api/client";
import { BINGX } from "@/features/black-friday/content";
import { BINGX_KYC_TRANSFER_URL } from "@/features/giveaway/content";
import { PAYMENT_DESTINATIONS } from "@/features/early-access/content";
import { BATCH_CURRENT, BATCH_RACE, BATCH_SEATS, BatchBingxSchema, USDT_WALLET, bingxFinished, type BatchPayView } from "@tradevantage/shared/schema";

const wib = (iso: string) =>
  `${new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Jakarta", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} WIB`;
const bca = PAYMENT_DESTINATIONS.bca.rows;

/** One person's seat: how much, by when, and where to send it. Checks for the payment by itself. */
export function PaySeat({ token, view }: { token: string; view: BatchPayView }) {
  const router = useRouter();
  const [method, setMethod] = useState<"usdt" | "bca">("usdt");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = view.status === "accepted";

  const racing = !!view.bingx.uid && view.bingx.place === null && view.bingx.left > 0 && view.status === "paid";

  useEffect(() => {
    if (!open && !racing) return;
    const t = setInterval(() => !document.hidden && router.refresh(), 20_000);
    return () => clearInterval(t);
  }, [open, racing, router]);

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await fetch(`${API_BASE}/batch/pay/${token}/receipt`, { method: "POST", body: fd });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message);
      router.refresh();
    } catch (e) {
      setError((e instanceof Error && e.message) || "Upload failed. Use a PNG or JPG under 5 MB.");
    } finally {
      setBusy(false);
    }
  }

  const first = view.name.trim().split(/\s+/)[0];
  if (!open || view.hasReceipt) {
    const [title, text] =
      view.status === "paid"
        ? ["You're in.", `Your seat in Batch ${BATCH_CURRENT} is paid. We'll message you on Telegram with what happens next.`]
        : open
          ? ["We have your receipt.", "Your seat is held while we check the bank account. We'll email you when it's confirmed."]
          : ["This seat was released.", "The time to pay ran out, so please don't send a payment now. Already paid? Message @amandiooo on Telegram."];
    return (
      <div className="mx-auto max-w-[520px] pt-16 md:pt-20">
        <h1 className="text-[clamp(2.5rem,7vw,4rem)] font-semibold leading-[1] tracking-[-0.04em]">{title}</h1>
        <p className="mt-5 max-w-[42ch] text-[18px] leading-[1.5] text-tv-graphite">{text}</p>
        {(open || view.status === "paid") && <div className="mt-10"><Race token={token} view={view} /></div>}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[520px] pt-16 md:pt-20">
      <h1 className="text-[clamp(2.5rem,7vw,4rem)] font-semibold leading-[1] tracking-[-0.04em]">{first}, you made it.</h1>
      <p className="mt-5 text-[18px] leading-[1.5] text-tv-graphite">
        {view.seatNo ? `Seat ${view.seatNo} of ${BATCH_SEATS} is` : "Your seat is"} held for you until <strong className="text-tv-ink">{wib(view.payBy)}</strong>.
      </p>

      <div role="radiogroup" aria-label="How to pay" className="mt-10 grid grid-cols-2 gap-1 rounded-full bg-tv-shadow p-1">
        {(["usdt", "bca"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)} className={cn("h-11 !rounded-full text-[16px] font-semibold transition-colors", method === m ? "bg-tv-ink text-tv-paper" : "text-tv-graphite hover:text-tv-ink")}>
            {m === "usdt" ? "USDT" : "BCA transfer"}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-[28px] bg-[#fff] p-6 md:p-8">
        <p className="text-[clamp(2.25rem,8vw,3.25rem)] font-semibold leading-none tracking-[-0.045em] tabular-nums">
          {method === "usdt" ? `${view.usdt.toFixed(2)} USDT` : `Rp ${view.idr.toLocaleString("en-US")}`}
        </p>
        {view.percent > 0 && <p className="mt-3 text-[15px] text-tv-graphite">{view.percent}% referral discount included.</p>}
        <dl className="mt-7 divide-y divide-tv-stone border-t border-tv-stone">
          {method === "usdt" ? (
            <>
              <Row label="Amount, to the cent" value={view.usdt.toFixed(2)} copy />
              <Row label="Network" value="TRC20 (Tron)" />
              <Row label="Wallet" value={USDT_WALLET} copy />
            </>
          ) : (
            bca.map((r) => <Row key={r.label} label={r.label} value={r.value} copy={"copyable" in r} />)
          )}
        </dl>
        {method === "usdt" ? (
          <p className="mt-6 text-[15px] leading-[1.5] text-tv-graphite">
            This exact amount is how we know it&apos;s you. Make sure it&apos;s what arrives after any exchange fee. This page updates by itself once the payment is confirmed.
          </p>
        ) : (
          <label className={cn("mt-6 flex h-12 cursor-pointer items-center justify-center rounded-[10px] bg-tv-ink text-[16px] font-semibold text-tv-paper focus-within:ring-2 focus-within:ring-tv-ink focus-within:ring-offset-2 hover:opacity-90", busy && "pointer-events-none opacity-50")}>
            {busy ? "Uploading" : "Upload transfer receipt"}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        )}
        {error && <p role="alert" className="mt-4 text-[15px] text-tv-downpaper">{error}</p>}
      </div>
      <Race token={token} view={view} />
    </div>
  );
}

/** The BingX race: optional. The first paid seats to finish all three steps get money, and BingX tells us who did what. */
function Race({ token, view }: { token: string; view: BatchPayView }) {
  const router = useRouter();
  const { steps, place, left } = view.bingx;
  const [uid, setUid] = useState(view.bingx.uid ?? "");
  const [editing, setEditing] = useState(!view.bingx.uid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    const ok = BatchBingxSchema.safeParse({ uid });
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/batch/pay/${token}/bingx`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ok.data) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message);
      setEditing(false);
      router.refresh();
    } catch (err) {
      setError((err instanceof Error && err.message) || "That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const { winners, prize, deposit } = BATCH_RACE;
  const won = place !== null && place <= winners;
  if (!left && !won) return null;
  const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
  const link = "font-semibold text-tv-ink underline underline-offset-4";
  const todo = [
    ["Pass KYC", !!steps?.kyc, ""],
    [`Deposit ${usd(deposit)}`, !!steps && steps.deposit >= deposit, steps?.deposit ? `${usd(steps.deposit)} so far` : "USDT or USDC"],
    ["Make one trade, any trade", !!steps?.traded, ""],
  ] as const;
  const status =
    steps?.ours === false
      ? "This UID isn't under TradeVantage yet. Open an account with our link or move yours, then change the UID."
      : !steps
        ? "We're checking your account."
        : bingxFinished(steps) && view.status !== "paid"
          ? "All done. Pay for your seat to lock your place."
          : "We check every minute. The sooner you finish, the better your place.";
  return (
    <section className="mt-4 rounded-[28px] bg-[#fff] p-6 md:p-8">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[24px] font-semibold leading-[1.15] tracking-[-0.03em]">{won ? `You're number ${place}. ${usd(prize)} is yours.` : `The first ${winners} get ${usd(prize)}`}</h2>
        {!won && <p className="shrink-0 text-[15px] tabular-nums text-tv-graphite">{left} left</p>}
      </div>
      <p className="mt-3 text-[16px] leading-[1.5] text-tv-graphite">{won ? `We'll send it to BingX UID ${view.bingx.uid}.` : "Optional, for paid seats. Be one of the fastest to do all three on BingX, with an account under TradeVantage."}</p>
      {!won && (
        <>
          <ul className="mt-5 divide-y divide-tv-stone border-y border-tv-stone">
            {todo.map(([label, done, note]) => (
              <li key={label} className="flex items-center gap-3 py-3.5 text-[16px] font-medium">
                <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-[13px]", done ? "bg-tv-signal text-tv-ink" : "border border-tv-stone")}>{done && "\u2713"}</span>
                <span className="flex-1">{label}<span className="sr-only">{done ? ", done" : ", not done yet"}</span></span>
                {note && <span className="text-[14px] font-normal tabular-nums text-tv-mute">{note}</span>}
              </li>
            ))}
          </ul>
          {editing ? (
            <form onSubmit={save} noValidate className="mt-5">
              <label htmlFor="bingx" className="block text-[14px] text-tv-mute">Your BingX UID</label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input id="bingx" inputMode="numeric" autoComplete="off" value={uid} onChange={(e) => setUid(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "bingx-error" : undefined} className="h-12 w-full min-w-0 shrink-0 rounded-[10px] border border-tv-stone bg-transparent px-4 text-[16px] tabular-nums outline-none focus:border-tv-ink sm:w-auto sm:flex-1" />
                <button disabled={busy} className="h-12 rounded-[10px] bg-tv-ink px-6 text-[16px] font-semibold text-tv-paper hover:opacity-90 disabled:opacity-50">{busy ? "Checking" : "Join the race"}</button>
              </div>
              {error && <p id="bingx-error" role="alert" className="mt-3 text-[15px] text-tv-downpaper">{error}</p>}
            </form>
          ) : (
            <div role="status" className="mt-4">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[14px] text-tv-mute">Your BingX UID</p>
                  <p className="mt-0.5 break-all text-[16px] font-medium tabular-nums">{view.bingx.uid ?? uid}</p>
                </div>
                <button type="button" onClick={() => setEditing(true)} className="h-10 shrink-0 !rounded-full border border-tv-stone px-4 text-[14px] font-medium hover:border-tv-ink">Change</button>
              </div>
              <p className="mt-4 text-[16px] leading-[1.5] text-tv-graphite">{status}</p>
            </div>
          )}
          {(editing || steps?.ours === false) && (
            <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[15px]">
              <a href={BINGX.url} target="_blank" rel="noopener noreferrer" className={link}>Open an account</a>
              <a href={BINGX_KYC_TRANSFER_URL} target="_blank" rel="noopener noreferrer" className={link}>Move an account you have</a>
            </p>
          )}
        </>
      )}
    </section>
  );
}

function Row({ label, value, copy }: { label: string; value: string; copy?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <dt className="text-[14px] text-tv-mute">{label}</dt>
        <dd className="mt-0.5 break-all text-[16px] font-medium">{value}</dd>
      </div>
      {copy && (
        <button type="button" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }, () => {})} className="h-10 shrink-0 !rounded-full border border-tv-stone px-4 text-[14px] font-medium hover:border-tv-ink">
          {copied ? "Copied" : "Copy"}
        </button>
      )}
    </div>
  );
}
