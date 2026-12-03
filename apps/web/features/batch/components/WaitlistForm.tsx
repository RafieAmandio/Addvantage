"use client";

import { useState } from "react";
import { BatchWaitlistSchema } from "@tradevantage/shared/schema";
import { joinBatchWaitlist } from "@/features/batch/actions";

/** One email field under the countdown. The desk emails the list when applications open. */
export function WaitlistForm() {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = BatchWaitlistSchema.safeParse({ email, website });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Enter a valid email");
    setError(null);
    setState("sending");
    const res = await joinBatchWaitlist(parsed.data);
    if (res.ok) return setState("done");
    setState("idle");
    setError("Something went wrong. Try again in a minute.");
  }

  if (state === "done") {
    return (
      <div role="status" className="w-full max-w-[520px] border-t border-tv-ink pt-5 text-center">
        <p className="tv-eyebrow text-tv-ink">You&apos;re on the list</p>
        <p className="mt-3 font-serif text-[22px] italic leading-snug text-tv-ink">{email}</p>
        <p className="mt-3 text-[14px] leading-relaxed text-tv-graphite">
          Applications open 4 January, 00:00 WIB. You&apos;ll get one email. Every application is read by hand.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="w-full max-w-[520px]">
      <p className="tv-eyebrow mb-4 text-tv-mute">By application only</p>
      <div
        className={
          "flex items-end gap-3 border-b pb-2 transition-colors " +
          (error ? "border-tv-downpaper" : "border-tv-stone focus-within:border-tv-ink hover:border-tv-graphite")
        }
      >
        <label htmlFor="waitlist-email" className="sr-only">Email</label>
        <input
          id="waitlist-email"
          type="email"
          autoComplete="email"
          placeholder="Your email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={!!error}
          className="min-w-0 flex-1 bg-transparent font-serif text-[26px] italic leading-tight text-tv-ink outline-none placeholder:text-tv-mute/60 sm:text-[30px]"
        />
        <button type="submit" disabled={state === "sending"} className="tv-btn tv-btn-ink shrink-0 disabled:opacity-50">
          {state === "sending" ? "Joining" : "Join the waitlist"}
        </button>
      </div>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" value={website} onChange={(e) => setWebsite(e.target.value)} />
      <p
        className={"mt-3 font-mono text-[11px] uppercase tracking-[0.14em] " + (error ? "text-tv-downpaper" : "text-tv-mute")}
        role={error ? "alert" : undefined}
      >
        {error ?? "One email when it opens \u00b7 Nothing else"}
      </p>
    </form>
  );
}
