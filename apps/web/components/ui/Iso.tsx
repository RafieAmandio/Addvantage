import type { CSSProperties } from "react";

/** Tiny isometric kit: unit boxes and coins drawn as inked SVG faces. x goes down-right, y down-left, z up. */
const C = Math.cos(Math.PI / 6);
const S = 0.5;
export const iso = (x: number, y: number, z: number, u = 10) => [(x - y) * C * u, ((x + y) * S - z) * u] as const;

export type Tone = { top: string; left: string; right: string; ink: string };
export const BRAND: Tone = { top: "#FFE45C", left: "#FFD400", right: "#B89A00", ink: "#0B0B0B" };
export const MUTE: Tone = { top: "#5A5A5A", left: "#444444", right: "#2E2E2E", ink: "#0B0B0B" };
export const WHITE: Tone = { top: "#F4F4F4", left: "#CFCFCF", right: "#9A9A9A", ink: "#0B0B0B" };

export type Box = { x: number; y: number; z: number; w?: number; d?: number; h?: number; tone?: Tone; style?: CSSProperties; className?: string };

const pts = (u: number, ...p: [number, number, number][]) => p.map(([x, y, z]) => iso(x, y, z, u).join(",")).join(" ");

export function IsoBox({ x, y, z, w = 1, d = 1, h = 1, tone = BRAND, u = 10, style, className }: Box & { u?: number }) {
  const X = x + w, Y = y + d, Z = z + h;
  return (
    <g style={style} className={className} stroke={tone.ink} strokeWidth={1} strokeLinejoin="round">
      <polygon points={pts(u, [x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z])} fill={tone.left} />
      <polygon points={pts(u, [X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z])} fill={tone.right} />
      <polygon points={pts(u, [x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z])} fill={tone.top} />
    </g>
  );
}

export type Coin = { x: number; y: number; z: number; r?: number; t?: number; tone?: Tone };

/** Draws boxes and coins back to front, viewBox fitted to the drawing. */
export function IsoScene({ boxes = [], coins = [], u = 10, className }: { boxes?: Box[]; coins?: Coin[]; u?: number; className?: string }) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const b of boxes)
    for (const dx of [0, b.w ?? 1]) for (const dy of [0, b.d ?? 1]) for (const dz of [0, b.h ?? 1]) {
      const [px, py] = iso(b.x + dx, b.y + dy, b.z + dz, u);
      xs.push(px); ys.push(py);
    }
  for (const c of coins) {
    const [px, py] = iso(c.x, c.y, c.z, u);
    const rx = (c.r ?? 1) * u * 1.22;
    xs.push(px - rx, px + rx); ys.push(py - (c.t ?? 0.3) * u - rx * 0.577, py + rx * 0.577);
  }
  const pad = 2;
  const minX = Math.min(...xs) - pad, minY = Math.min(...ys) - pad;
  const items = [
    ...boxes.map((b) => ({ k: b.x + b.y + b.z, el: <IsoBox {...b} u={u} /> })),
    ...coins.map((c) => ({ k: c.x + c.y + c.z, el: <IsoCoin {...c} u={u} /> })),
  ].sort((a, b) => a.k - b.k);
  return (
    <svg viewBox={`${minX} ${minY} ${Math.max(...xs) + pad - minX} ${Math.max(...ys) + pad - minY}`} className={className} aria-hidden>
      {items.map((it, i) => <g key={i}>{it.el}</g>)}
    </svg>
  );
}

/** A coin lying flat at (x, y, z): radius r, thickness t, in iso units. */
export function IsoCoin({ x, y, z, r = 1, t = 0.3, tone = BRAND, u = 10 }: { x: number; y: number; z: number; r?: number; t?: number; tone?: Tone; u?: number }) {
  const [cx, cy] = iso(x, y, z, u);
  const rx = r * u * 1.22;
  const ry = rx * 0.577;
  const th = t * u;
  return (
    <g stroke={tone.ink} strokeWidth={1}>
      <path d={`M${cx - rx},${cy - th} L${cx - rx},${cy} A${rx},${ry} 0 0 0 ${cx + rx},${cy} L${cx + rx},${cy - th} Z`} fill={tone.right} />
      <ellipse cx={cx} cy={cy - th} rx={rx} ry={ry} fill={tone.top} />
      <ellipse cx={cx} cy={cy - th} rx={rx * 0.62} ry={ry * 0.62} fill="none" stroke={tone.left} strokeWidth={1.5} />
    </g>
  );
}
