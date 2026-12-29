"use client";

import { useEffect } from "react";
import { canOpenRoute } from "@tradevantage/shared";
import { PaywallOverlay } from "@/components/ui/Paywall";
import { useAppState } from "@/lib/state";

const LABS_URL = "https://chart.tradevantage.gg";

/** Sends VIPs to the live chart, its own site on the same login. Everyone else gets the paywall. */
export function OpenLabs() {
  const { tier } = useAppState();
  const allowed = canOpenRoute(tier, "/app/lab");
  useEffect(() => {
    if (allowed) window.location.replace(LABS_URL);
  }, [allowed]);
  if (!allowed)
    return (
      <div className="relative h-[calc(100svh-80px)] min-h-[560px]">
        <PaywallOverlay surface="Chart Lab" reason="The live chart, order flow and key levels are for VIP+ members." />
      </div>
    );
  return (
    <p className="mt-10 text-center text-[15px] text-white/60">
      Opening your chart.{" "}
      <a href={LABS_URL} className="text-brand">
        Open it now
      </a>
    </p>
  );
}
