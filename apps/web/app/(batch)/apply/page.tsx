import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@/features/marketing/landing.css";
import { tvFonts } from "@/features/marketing/lib/fonts";
import { StreamApplyForm } from "@/features/batch/components/StreamApplyForm";
import { STREAM_RESULT_TIME } from "@tradevantage/shared/schema";

export const metadata: Metadata = {
  title: { absolute: "Apply | TradeVantage" },
  description: "Apply for a seat at the TradeVantage desk.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#F4F3EF" };

export default function ApplyPage() {
  return (
    <main className={`tv-landing min-h-screen bg-tv-paper px-4 pb-24 text-tv-ink ${tvFonts}`}>
      <header className="flex justify-center pt-8 md:pt-10">
        <Link href="/" aria-label="TradeVantage home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/lockup-paper.svg" alt="+ vantage" width={319} height={73} className="h-[28px] w-auto md:h-[34px]" />
        </Link>
      </header>
      <div className="mx-auto max-w-[560px] pb-12 pt-14 md:pt-20">
        <h1 className="text-[clamp(2.5rem,6vw,4rem)] font-semibold leading-[0.95] tracking-[-0.04em]">Earn your seat.</h1>
        <p className="mt-4 font-mono text-[12px] uppercase tracking-[0.12em] text-tv-mute">Results by email at {STREAM_RESULT_TIME} today</p>
      </div>
      <StreamApplyForm />
    </main>
  );
}
