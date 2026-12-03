"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const UNITS = [
  ["Days", 86_400_000],
  ["Hours", 3_600_000],
  ["Minutes", 60_000],
  ["Seconds", 1_000],
] as const;

/** Counts down to `to`; at zero it refreshes so the server renders the open page. Blank until mounted, so server and client agree. */
export function Countdown({ to }: { to: string }) {
  const router = useRouter();
  const end = Date.parse(to);
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => {
      const ms = end - Date.now();
      setLeft(Math.max(0, ms));
      if (ms <= 0) router.refresh();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [end, router]);

  let rest = left ?? 0;
  return (
    <div role="timer" aria-label="Time until applications open" className="flex items-start justify-center">
      {UNITS.map(([label, size], i) => {
        const v = Math.floor(rest / size);
        rest -= v * size;
        return (
          <div key={label} className="flex items-start">
            {i > 0 && <span aria-hidden className="px-2 pt-1 font-mono text-[clamp(1.75rem,5vw,3.25rem)] leading-none text-tv-stone md:px-4">:</span>}
            <div className="flex w-[clamp(3.6rem,11vw,6.5rem)] flex-col items-center">
              <span className="font-mono text-[clamp(2.25rem,6.4vw,4.25rem)] font-medium leading-none tracking-[-0.04em] tabular-nums">
                {left === null ? "--" : String(v).padStart(2, "0")}
              </span>
              <span className="tv-eyebrow mt-3 text-tv-mute">{label}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
