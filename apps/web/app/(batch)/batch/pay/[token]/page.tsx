import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import "@/features/marketing/landing.css";
import { PaySeat } from "@/features/batch/components/PaySeat";
import { tvFonts } from "@/features/marketing/lib/fonts";
import { apiGet } from "@/lib/api/client-server";
import { BATCH_CURRENT, type BatchPayView } from "@tradevantage/shared/schema";

// The link is private: keep it out of search and out of the address sent to other sites.
export const metadata: Metadata = {
  title: { absolute: `Your seat in Batch ${BATCH_CURRENT} | TradeVantage` },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const viewport: Viewport = { themeColor: "#F4F3EF" };
export const dynamic = "force-dynamic";

export default async function PayPage({ params }: { params: { token: string } }) {
  const view = await apiGet<BatchPayView>(`/batch/pay/${encodeURIComponent(params.token)}`).catch((err: unknown) => {
    if (err instanceof Error && /^API 40[04]/.test(err.message)) return null;
    throw err;
  });
  if (!view) notFound();
  return (
    <main className={`tv-landing min-h-screen bg-tv-paper px-4 pb-24 text-tv-ink ${tvFonts}`}>
      <header className="mx-auto max-w-[520px] pt-8 md:pt-10">
        <Link href="/" aria-label="TradeVantage home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/lockup-paper.svg" alt="+ vantage" width={319} height={73} className="h-[28px] w-auto md:h-[34px]" />
        </Link>
      </header>
      <PaySeat token={params.token} view={view} />
    </main>
  );
}
