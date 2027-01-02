import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@/features/marketing/landing.css";
import { tvFonts } from "@/features/marketing/lib/fonts";
import { HeroRidge } from "@/features/marketing/components/HeroRidge";
import { landingData } from "@/features/marketing/lib/landing";
import { BatchApplyForm } from "@/features/batch/components/BatchApplyForm";
import {
  BATCH_CURRENT,
  BATCH_INCLUDES,
  BATCH_OPENS_AT,
  BATCH_SEATS,
  BATCH_STARTS,
  BATCH_WHY,
  batchIsOpen,
} from "@tradevantage/shared/schema";
import { WaitlistForm } from "@/features/batch/components/WaitlistForm";
import { Countdown } from "@/features/batch/components/Countdown";

export const metadata: Metadata = {
  title: { absolute: `Batch ${BATCH_CURRENT} | TradeVantage` },
  description: `Apply for the TradeVantage ${BATCH_CURRENT} batch. ${BATCH_SEATS} seats. Opens ${BATCH_STARTS}.`,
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
                {BATCH_SEATS} seats. Applications are open.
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


      {open && (
        <section
          id="apply"
          className="scroll-mt-0 px-4 pb-24 pt-20 md:px-8 md:pt-28"
        >
          <BatchApplyForm />
        </section>
      )}

      <section className="border-t border-tv-stone px-4 py-20 md:px-8 md:py-28">
        <div className="mx-auto grid max-w-[1000px] gap-10 md:grid-cols-2 md:gap-16">
          <div>
            <h2 className="text-[clamp(2rem,4vw,3rem)] font-semibold leading-[1] tracking-[-0.035em]">What a seat includes</h2>
            <p className="mt-5 max-w-[38ch] text-[17px] leading-[1.55] text-tv-graphite">{BATCH_WHY}</p>
          </div>
          <ul className="grid grid-cols-2 gap-3 md:gap-4">
            {BATCH_INCLUDES.map(([art, name, note], i) => (
              <li key={art} className={`row-span-3 grid grid-rows-subgrid gap-0 rounded-[24px] bg-[#fff] p-5 md:p-6 ${i ? "" : "col-span-2"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/email/batch/get-${art}.png`} alt="" width={i ? 150 : 444} height={i ? 113 : 190} loading="lazy" className="h-auto max-w-full" />
                <h3 className={`mt-4 font-semibold leading-[1.25] tracking-[-0.015em] ${i ? "text-[17px]" : "text-[21px]"}`}>{name}</h3>
                <p className="mt-1 text-[15px] leading-[1.45] text-tv-graphite">{note}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
