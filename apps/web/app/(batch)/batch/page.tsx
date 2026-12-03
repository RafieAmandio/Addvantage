import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@/features/marketing/landing.css";
import { MarketingFooter } from "@/features/marketing/components/MarketingFooter";
import { tvFonts } from "@/features/marketing/lib/fonts";
import { HeroRidge } from "@/features/marketing/components/HeroRidge";
import { landingData } from "@/features/marketing/lib/landing";
import { BatchApplyForm } from "@/features/batch/components/BatchApplyForm";
import {
  BATCH_CURRENT,
  BATCH_OPENS_AT,
  BATCH_STARTS,
  batchIsOpen,
} from "@tradevantage/shared/schema";
import { BatchAbout } from "@/features/batch/components/BatchAbout";
import { WaitlistForm } from "@/features/batch/components/WaitlistForm";
import { Countdown } from "@/features/batch/components/Countdown";

export const metadata: Metadata = {
  title: { absolute: `Batch ${BATCH_CURRENT} | TradeVantage` },
  description: `Apply for the TradeVantage ${BATCH_CURRENT} batch. Admission on merit. Starts ${BATCH_STARTS}.`,
};

export const viewport: Viewport = { themeColor: "#F4F3EF" };

// Rendered per request: before BATCH_OPENS_AT it shows the countdown, after it the form.
export const dynamic = "force-dynamic";

export default function BatchPage() {
  const open = batchIsOpen();
  return (
    <main
      className={`tv-landing min-h-screen bg-tv-paper text-tv-ink ${tvFonts}`}
    >
      <section className="flex min-h-[640px] flex-col overflow-hidden h-svh">
        <header className="flex justify-center pt-8 md:pt-10">
          <Link href="/" aria-label="TradeVantage home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/lockup-paper.svg"
              alt="+ vantage"
              width={319}
              height={73}
              className="h-[28px] w-auto md:h-[34px]"
            />
          </Link>
        </header>
        <div className="flex flex-1 flex-col items-center justify-center px-4 pt-6 text-center">
          <h1 className="text-[clamp(2.75rem,7vw,6rem)] font-semibold leading-[0.95] tracking-[-0.04em]">
            <span className="block">Earn your seat</span>
            <span className="block">in Batch {BATCH_CURRENT}.</span>
          </h1>
          {open ? (
            <>
              <p className="tv-eyebrow mt-7 text-tv-mute">
                Applications are open
              </p>
              <a href="#apply" className="tv-btn tv-btn-ink mt-9">
                Apply now{" "}
                <span aria-hidden className="tv-arrow">
                  &rarr;
                </span>
              </a>
            </>
          ) : (
            <>
              <p className="tv-eyebrow mt-7 text-tv-mute">
                Registration opens {BATCH_STARTS}, 00:00 WIB
              </p>
              <div className="mt-10">
                <Countdown to={BATCH_OPENS_AT} />
              </div>
              <div className="mt-10 flex w-full justify-center">
                <WaitlistForm />
              </div>
            </>
          )}
        </div>
        <HeroRidge
          d={landingData().ridge}
          className="relative h-[34svh] min-h-[200px] shrink-0"
        />
      </section>

      <BatchAbout />

      {open && (
        <section
          id="apply"
          className="scroll-mt-0 px-4 pb-24 pt-20 md:px-8 md:pt-28"
        >
          <div className="mx-auto mb-14 max-w-[640px] text-center">
            <p className="tv-eyebrow text-tv-mute">The application</p>
            <h2 className="mt-4 text-[clamp(2rem,4vw,3rem)] font-semibold leading-[1] tracking-[-0.035em]">
              Tell us how you trade.
            </h2>
            <p className="mx-auto mt-4 max-w-[40ch] text-[17px] leading-[1.55] text-tv-graphite">
              Three parts, about ten minutes. Every application is read by the
              desk.
            </p>
          </div>
          <BatchApplyForm />
        </section>
      )}
      <MarketingFooter snapshot={false} />
    </main>
  );
}
