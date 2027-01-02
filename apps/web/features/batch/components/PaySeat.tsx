"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { API_BASE } from "@/lib/api/client";
import { PAYMENT_DESTINATIONS } from "@/features/early-access/content";
import { BATCH_CURRENT, BATCH_SEATS, USDT_WALLET, type BatchPayView } from "@tradevantage/shared/schema";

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

  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => !document.hidden && router.refresh(), 20_000);
    return () => clearInterval(t);
  }, [open, router]);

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
      <div className="mx-auto max-w-[560px] pt-24 text-center md:pt-32">
        <h1 className="text-[clamp(2.5rem,7vw,4rem)] font-semibold leading-[1] tracking-[-0.04em]">{title}</h1>
        <p className="mx-auto mt-5 max-w-[42ch] text-[18px] leading-[1.5] text-tv-graphite">{text}</p>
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
    </div>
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
