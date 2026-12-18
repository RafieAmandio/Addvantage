import { useId } from "react";
import { cn } from "@/lib/cn";

/*
 * Small round logos drawn in SVG, so they look the same on every OS (emoji flags show as
 * letters on Windows). Flags are simplified to read at 20 to 40 px, not to be exact.
 */
type Mark = (id: string) => React.ReactNode;

const stripes = (cols: string[], vertical = false): Mark => () =>
  cols.map((c, i) =>
    vertical ? (
      <rect key={i} x={(i * 32) / cols.length} y={0} width={32 / cols.length + 0.2} height={32} fill={c} />
    ) : (
      <rect key={i} x={0} y={(i * 32) / cols.length} width={32} height={32 / cols.length + 0.2} fill={c} />
    ),
  );

const UNION_JACK = (
  <>
    <rect width="32" height="32" fill="#012169" />
    <path d="M0 0L32 32M32 0L0 32" stroke="#fff" strokeWidth="6" />
    <path d="M0 0L32 32M32 0L0 32" stroke="#C8102E" strokeWidth="2" />
    <path d="M16 0V32M0 16H32" stroke="#fff" strokeWidth="9" />
    <path d="M16 0V32M0 16H32" stroke="#C8102E" strokeWidth="5" />
  </>
);

const star = (cx: number, cy: number, r: number, fill: string, key?: number) => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    // Rounded: Node and the browser differ in the last float digit, which breaks hydration.
    return `${(cx + rr * Math.cos(a)).toFixed(3)},${(cy + rr * Math.sin(a)).toFixed(3)}`;
  }).join(" ");
  return <polygon key={key} points={pts} fill={fill} />;
};

const FLAGS: Record<string, Mark> = {
  USD: () => (
    <>
      {stripes(["#B22234", "#fff", "#B22234", "#fff", "#B22234", "#fff", "#B22234"])("")}
      <rect width="16" height="16" fill="#3C3B6E" />
      {[4, 8, 12].flatMap((x) => [4, 8, 12].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="0.9" fill="#fff" />))}
    </>
  ),
  EUR: () => (
    <>
      <rect width="32" height="32" fill="#003399" />
      {Array.from({ length: 12 }, (_, i) => star(16 + 9 * Math.cos((i * Math.PI) / 6), 16 + 9 * Math.sin((i * Math.PI) / 6), 1.7, "#FFCC00", i))}
    </>
  ),
  GBP: () => UNION_JACK,
  JPY: () => (
    <>
      <rect width="32" height="32" fill="#fff" />
      <circle cx="16" cy="16" r="7" fill="#BC002D" />
    </>
  ),
  CHF: () => (
    <>
      <rect width="32" height="32" fill="#DA291C" />
      <path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#fff" />
    </>
  ),
  CAD: () => (
    <>
      {stripes(["#D52B1E", "#fff", "#fff", "#D52B1E"], true)("")}
      <path d="M16 8l2 4 3-1-1 6 2-1v2l-4 1 .5 3h-5l.5-3-4-1v-2l2 1-1-6 3 1z" fill="#D52B1E" />
    </>
  ),
  AUD: () => (
    <>
      <rect width="32" height="32" fill="#012169" />
      <g transform="scale(.5)">{UNION_JACK}</g>
      {star(8, 24, 3.2, "#fff")}
      {star(24, 9, 1.8, "#fff")}
      {star(20, 17, 1.8, "#fff")}
      {star(27, 16, 1.8, "#fff")}
      {star(24, 25, 1.8, "#fff")}
    </>
  ),
  NZD: () => (
    <>
      <rect width="32" height="32" fill="#012169" />
      <g transform="scale(.5)">{UNION_JACK}</g>
      {[[24, 9], [20, 17], [27, 16], [24, 25]].map(([x, y], i) => (
        <g key={i}>
          {star(x!, y!, 2.4, "#fff")}
          {star(x!, y!, 1.6, "#C8102E")}
        </g>
      ))}
    </>
  ),
  CNY: () => (
    <>
      <rect width="32" height="32" fill="#DE2910" />
      {star(10, 11, 5, "#FFDE00")}
    </>
  ),
  DE: () => stripes(["#000", "#DD0000", "#FFCE00"])(""),
  FR: () => stripes(["#0055A4", "#fff", "#EF4135"], true)(""),
};

const COIN: Record<string, [string, string, string]> = {
  XAU: ["#F5C542", "#B8860B", "Au"],
  XAG: ["#E3E6EA", "#8A9099", "Ag"],
  HG1: ["#E08A55", "#9A4A22", "Cu"],
};

/** Index → the flag of its home market. */
const INDEX_FLAG: Record<string, string> = { SPX: "USD", NDX: "USD", DJI: "USD", DXY: "USD", FTSE: "GBP", DAX: "DE", FCHI: "FR", STOXX50E: "EUR" };

function Circle({ size, children, className }: { size: number; children: React.ReactNode; className?: string }) {
  // useId gives ":r1:"; colons break url(#...), so strip them.
  const id = `clip${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={cn("shrink-0 rounded-full ring-1 ring-black/40", className)} aria-hidden>
      <clipPath id={id}>
        <circle cx="16" cy="16" r="16" />
      </clipPath>
      <g clipPath={`url(#${id})`}>{children}</g>
    </svg>
  );
}

function Single({ code, size, className }: { code: string; size: number; className?: string }) {
  const coin = COIN[code];
  if (coin)
    return (
      <Circle size={size} className={className}>
        <rect width="32" height="32" fill={coin[0]} />
        <circle cx="16" cy="16" r="12" fill="none" stroke={coin[1]} strokeWidth="1.5" />
        <text x="16" y="20.5" textAnchor="middle" fontSize="12" fontWeight="700" fill={coin[1]} fontFamily="Geist, sans-serif">
          {coin[2]}
        </text>
      </Circle>
    );
  if (code === "WTI")
    return (
      <Circle size={size} className={className}>
        <rect width="32" height="32" fill="#1F1F1F" />
        <path d="M16 7c4 6 7 9.5 7 13a7 7 0 01-14 0c0-3.5 3-7 7-13z" fill="#FFD400" />
      </Circle>
    );
  const flag = FLAGS[code] ?? FLAGS[INDEX_FLAG[code] ?? ""];
  if (flag) return <Circle size={size} className={className}>{flag(code)}</Circle>;
  return (
    <Circle size={size} className={className}>
      <rect width="32" height="32" fill="#2A2A2A" />
      <text x="16" y="20" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff" fontFamily="Geist, sans-serif">
        {code.slice(0, 2)}
      </text>
    </Circle>
  );
}

/** Pair logo: two overlapping circles for FX and metal/currency pairs, one for indices and HG1. */
export function AssetLogo({ symbol, size = 32, className }: { symbol: string; size?: number; className?: string }) {
  const s = symbol.replace("/", "").toUpperCase();
  const pair = /^[A-Z]{6}$/.test(s) && !INDEX_FLAG[s];
  if (!pair) return <Single code={INDEX_FLAG[s] ? s : s.slice(0, 3)} size={size} className={className} />;
  const small = Math.round(size * 0.78);
  return (
    <span className={cn("relative inline-flex shrink-0", className)} style={{ width: size * 1.25, height: size }}>
      <Single code={s.slice(0, 3)} size={small} className="absolute left-0 top-0 z-10" />
      <Single code={s.slice(3)} size={small} className="absolute bottom-0 right-0" />
    </span>
  );
}
