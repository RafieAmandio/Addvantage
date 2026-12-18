"use client";

import dynamic from "next/dynamic";
import { Shortcuts } from "./Shortcuts";

// Opens only on a key press or click, so its code loads after the page. Shortcuts stays eager:
// it owns the key and help-button listeners, which must work from the first click.
const SearchPalette = dynamic(() => import("@/features/search/components/SearchPalette").then((m) => m.SearchPalette), { ssr: false });

export function LazyOverlays() {
  return (
    <>
      <Shortcuts />
      <SearchPalette />
    </>
  );
}
