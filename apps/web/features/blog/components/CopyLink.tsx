"use client";

import { useState } from "react";

export function CopyLink() {
  const [note, setNote] = useState("Copy link");
  return (
    <button
      type="button"
      aria-live="polite"
      onClick={() => {
        navigator.clipboard.writeText(window.location.href).then(
          () => setNote("Copied"),
          () => setNote("Not copied"),
        );
        setTimeout(() => setNote("Copy link"), 2000);
      }}
      className="h-10 shrink-0 rounded-full border border-tv-stone px-4 text-[14px] font-medium transition-colors hover:border-tv-ink"
    >
      {note}
    </button>
  );
}
