import type { Metadata } from "next";
import { RECAP_CSS, RECAP_HTML } from "@/features/recap/recapMarkup";
import { RecapMount } from "@/features/recap/RecapMount";

export const metadata: Metadata = { title: "2026 Recap" };

/** The 2026 call recap dashboard: every call, filterable, with charts. Data + images in public/recap-2026. */
export default function RecapPage() {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap"
      />
      <style dangerouslySetInnerHTML={{ __html: RECAP_CSS }} />
      <div className="tvr" dangerouslySetInnerHTML={{ __html: RECAP_HTML }} />
      <RecapMount />
    </>
  );
}
