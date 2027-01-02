"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { MARKETS, type Market } from "@/features/blog/lib/browse";
import { cn } from "@/lib/cn";

/** Market filter: one ink pill that slides to the market picked. */
export function MarketTabs({ markets, value, onPick }: { markets: Market[]; value: Market | null; onPick: (m: Market | null) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const el = row.current!;
    const measure = () => {
      const on = el.querySelector<HTMLElement>('[aria-pressed="true"]')!;
      setPill({ x: on.offsetLeft, w: on.offsetWidth });
    };
    measure();
    // Widths change when the brand font arrives.
    const seen = new ResizeObserver(measure);
    el.querySelectorAll("button").forEach((b) => seen.observe(b));
    return () => seen.disconnect();
  }, [value, markets.length]);

  return (
    <div role="group" aria-label="Filter by market" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <div ref={row} className="relative flex w-max gap-1">
        {pill && <span aria-hidden className="tv-pill absolute left-0 top-0 h-11 rounded-full bg-tv-ink" style={{ width: pill.w, transform: `translateX(${pill.x}px)` }} />}
        {[null, ...markets].map((m) => (
          <button
            key={m ?? "all"}
            type="button"
            aria-pressed={m === value}
            onClick={(e) => {
              e.currentTarget.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
              if (m !== value) onPick(m);
            }}
            className={cn("relative h-11 whitespace-nowrap !rounded-full px-5 text-[15px] font-medium transition-colors duration-300", m === value ? "text-tv-paper" : "text-tv-graphite hover:text-tv-ink", m === value && !pill && "bg-tv-ink")}
          >
            {m ? MARKETS[m] : "All"}
          </button>
        ))}
      </div>
    </div>
  );
}
