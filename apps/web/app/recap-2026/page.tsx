import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { RecapView } from "@/features/recap/RecapView";

const title = "TradeVantage 2026 Recap: 154 calls, +73.5R";
const description = "Every call from our first six months, checked on real price. Filter it, open any call.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: { title, description, type: "website", siteName: "TradeVantage", url: "https://tradevantage.gg/recap-2026" },
  twitter: { card: "summary", title, description },
};

export const viewport: Viewport = { themeColor: "#0E0F11" };

/** Public copy of the members' recap. The 64px header matches the sticky filter bar's top offset. */
export default function PublicRecapPage() {
  return (
    <main className="min-h-screen bg-[#0E0F11]">
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-[#2A2B30] bg-[#0E0F11] px-5">
        <Link href="/" aria-label="TradeVantage home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/lockup-desk.svg" alt="TradeVantage" className="h-7 w-auto" />
        </Link>
        <Link href="/batch" className="rounded-lg bg-[#FFD400] px-4 py-2 text-sm font-semibold text-[#111214]">
          Apply
        </Link>
      </header>
      <RecapView />
    </main>
  );
}
