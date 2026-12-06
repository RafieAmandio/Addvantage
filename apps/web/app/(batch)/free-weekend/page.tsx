import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@/features/marketing/landing.css";
import { tvFonts } from "@/features/marketing/lib/fonts";
import { HeroRidge } from "@/features/marketing/components/HeroRidge";
import { landingData } from "@/features/marketing/lib/landing";
import { StreamApplyForm } from "@/features/batch/components/StreamApplyForm";

export const metadata: Metadata = {
  title: { absolute: "Free weekend | TradeVantage" },
  description: "Apply for a free weekend at the TradeVantage desk.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#F4F3EF" };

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
          <h1 className="text-[clamp(3rem,7.5vw,7rem)] font-semibold leading-[0.9] tracking-[-0.045em]">Earn your<br className="hidden lg:block" /> seat.</h1>
        </div>
        <HeroRidge d={landingData().ridge} className="relative hidden h-[30svh] min-h-[180px] shrink-0 lg:block" />
      </aside>
      <section className="px-5 pb-20 pt-8 md:px-10 lg:flex lg:min-h-svh lg:items-start lg:justify-center lg:pt-[12vh]">
        <div className="w-full max-w-[480px]">
          <StreamApplyForm />
          <p className="mt-12 text-[14px] text-tv-mute">
            Problem with the form? Message{" "}
            <a href="https://t.me/amandiooo" target="_blank" rel="noopener noreferrer" className="font-medium text-tv-ink hover:opacity-70">
              @amandiooo
            </a>{" "}
            on Telegram.
          </p>
        </div>
      </section>
    </main>
  );
}
