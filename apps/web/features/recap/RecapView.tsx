import { RECAP_CSS, RECAP_HTML } from "./recapMarkup";
import { RecapMount } from "./RecapMount";

/** The 2026 call recap dashboard. Data + images in public/recap-2026. Used by /app/recap-2026 and the public /recap-2026. */
export function RecapView() {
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
