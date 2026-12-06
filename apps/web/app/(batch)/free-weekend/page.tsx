import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@/features/marketing/landing.css";
import { tvFonts } from "@/features/marketing/lib/fonts";
import { HeroRidge } from "@/features/marketing/components/HeroRidge";
import { landingData } from "@/features/marketing/lib/landing";
import { StreamApplyForm } from "@/features/batch/components/StreamApplyForm";
import { STREAM_RESULT_TIME } from "@tradevantage/shared/schema";

export const metadata: Metadata = {
  title: { absolute: "Free weekend | TradeVantage" },
  description: "Apply for a free weekend at the TradeVantage desk.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#F4F3EF" };

const FACTS = [
  ["Today only", "Open during the live stream"],
  ["Three steps", "About five minutes"],
  ["Results", `By email at ${STREAM_RESULT_TIME} today`],
] as const;

// Split layout: the brand panel (paper, ridge) on the left, the form on white on the right.
// On a phone the panel shrinks to a short header above the form.
export default function FreeWeekendPage() {
  return (
    <main className={`tv-landing min-h-screen bg-tv-white text-tv-ink lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] ${tvFonts}`}>
      <aside className="relative flex flex-col overflow-hidden border-b border-tv-stone bg-tv-paper lg:sticky lg:top-0 lg:h-svh lg:border-b-0 lg:border-r">
        <div className="px-5 pt-6 md:px-10 md:pt-10">
          <Link href="/" aria-label="TradeVantage home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/lockup-paper.svg" alt="+ vantage" width={319} height={73} className="h-[24px] w-auto md:h-[30px]" />
          </Link>
        </div>
        <div className="px-5 pb-7 pt-8 md:px-10 lg:flex-1 lg:pt-[12vh]">
          <p className="tv-eyebrow text-tv-mute">Live stream &middot; Free weekend</p>
          <h1 className="mt-4 text-[clamp(2.5rem,5.5vw,4.75rem)] font-semibold leading-[0.95] tracking-[-0.04em]">Earn your seat.</h1>
          <dl className="mt-10 hidden max-w-[380px] divide-y divide-tv-stone border-y border-tv-stone lg:block">
            {FACTS.map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-6 py-3.5">
                <dt className="font-mono text-[11px] uppercase tracking-[0.12em] text-tv-mute">{k}</dt>
                <dd className="text-right text-[15px] text-tv-ink">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.12em] text-tv-mute lg:hidden">Results by email at {STREAM_RESULT_TIME} today</p>
        </div>
        <HeroRidge d={landingData().ridge} className="relative hidden h-[30svh] min-h-[180px] shrink-0 lg:block" />
      </aside>
      <section className="px-5 pb-20 pt-8 md:px-10 lg:flex lg:min-h-svh lg:items-start lg:justify-center lg:pt-[12vh]">
        <StreamApplyForm />
      </section>
    </main>
  );
}
