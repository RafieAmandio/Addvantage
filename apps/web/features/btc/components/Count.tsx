"use client";

import { AnimatedNumber } from "@/components/ui/AnimatedNumber";

/** Count-up from 0 for server components, which cannot pass a format function. */
export function Count({ value, decimals = 0, signed = false, duration = 800 }: { value: number; decimals?: number; signed?: boolean; duration?: number }) {
  return <AnimatedNumber value={value} from={0} duration={duration} format={(n) => `${signed && n > 0 ? "+" : ""}${n.toFixed(decimals)}`} />;
}
