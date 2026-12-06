"use client";

import { useEffect } from "react";

declare global {
  interface Window { __tvRecap?: () => Promise<void> }
}

/** Loads public/recap-2026/recap.js once and mounts the story on the page's markup. */
export function RecapMount() {
  useEffect(() => {
    if (window.__tvRecap) { void window.__tvRecap(); return; }
    const s = document.createElement("script");
    s.src = "/recap-2026/recap.js";
    s.onload = () => void window.__tvRecap?.();
    document.body.appendChild(s);
  }, []);
  return null;
}
