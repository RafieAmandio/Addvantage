import type { CSSProperties } from "react";
import { BRAND, IsoBox, WHITE, iso } from "./Iso";

/** 3x3x3 block that pulls apart along its axes and snaps back together. */
export function IsoLoader({ label = "Loading" }: { label?: string }) {
  const cubes = [];
  for (let k = 0; k < 3; k++)
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        if (i === 1 && j === 1 && k === 1) continue;
        const [dx, dy] = iso(i - 1, j - 1, k - 1, 9);
        cubes.push({ i, j, k, style: { "--dx": `${dx}px`, "--dy": `${dy}px`, animationDelay: `${(i + j + (2 - k)) * 40}ms` } as CSSProperties });
      }
  cubes.sort((a, b) => a.i + a.j + a.k - (b.i + b.j + b.k));
  return (
    <div className="flex flex-col items-center gap-5" role="status" aria-live="polite">
      <svg viewBox="-80 -90 160 150" className="h-36 w-36" aria-hidden>
        {cubes.map((c) => (
          <IsoBox key={`${c.i}${c.j}${c.k}`} x={c.i - 1.5} y={c.j - 1.5} z={c.k - 1.5} u={16} tone={c.k === 1 ? WHITE : BRAND} className="iso-explode" style={c.style} />
        ))}
      </svg>
      <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">{label}</span>
    </div>
  );
}
