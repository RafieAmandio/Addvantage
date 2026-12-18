"use client";

import { useEffect, useState } from "react";
import { greeting } from "@/features/dashboard/lib/greeting";
import { useAppState } from "@/lib/state";
import { RecapBanner } from "@/features/recap/RecapBanner";
import { AtrProvider, Live } from "./DashboardLive";

/**
 * Page frame for the dashboard. Every data panel arrives as its own slot, wrapped in its own
 * Suspense boundary by the server page, so each one streams in when its data lands instead of
 * the whole page waiting for the slowest source.
 */
interface Props {
  highImpact: React.ReactNode;
  openSetups: React.ReactNode;
  strip: React.ReactNode;
  hero: React.ReactNode;
  plan: React.ReactNode;
  newsColumn: React.ReactNode;
  calendar: React.ReactNode;
  fearGreed: React.ReactNode;
  range: React.ReactNode;
  watchlist: React.ReactNode;
}

export function DashboardClient({ highImpact, openSetups, strip, hero, plan, newsColumn, calendar, fearGreed, range, watchlist }: Props) {
  const { operatorName } = useAppState();
  const [hour, setHour] = useState<number | null>(null);
  const [stamp, setStamp] = useState("");

  useEffect(() => {
    const d = new Date();
    setHour(d.getHours());
    setStamp(
      d.toLocaleString("en-GB", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
      }),
    );
  }, []);

  const greet = hour === null ? "Welcome" : greeting(hour);

  return (
    <AtrProvider>
      <div className="flex flex-col gap-4 px-4 pb-10 sm:px-6">
        <div className="enter flex flex-wrap items-end justify-between gap-x-6 gap-y-2 pt-1">
          <p className="font-num text-[30px] font-semibold leading-8 text-white">
            {greet}, <span className="text-brand">{operatorName}</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 whitespace-nowrap text-[13px] text-white/55">
            {stamp && <span>{stamp}</span>}
            <span><b className="font-semibold text-white">{highImpact}</b> high-impact items</span>
            <span><b className="font-semibold text-white">{openSetups}</b> open setups</span>
          </div>
        </div>

        <RecapBanner />

        <div className="enter" style={{ "--i": 1 } as React.CSSProperties}>
          {strip}
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="enter flex min-w-0 flex-col lg:col-span-2" style={{ "--i": 2 } as React.CSSProperties}>
            {hero}
          </div>
          <div className="enter flex min-w-0 flex-col" style={{ "--i": 3 } as React.CSSProperties}>
            {plan}
          </div>
        </div>

        {/* Two columns that stack on phones in reading order. */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="enter flex min-w-0 flex-col gap-4 lg:col-span-2" style={{ "--i": 4 } as React.CSSProperties}>
            {newsColumn}
          </div>
          <div className="enter flex min-w-0 flex-col gap-4" style={{ "--i": 5 } as React.CSSProperties}>
            <Live>{calendar}</Live>
            <Live>{fearGreed}</Live>
            <Live>{range}</Live>
            {watchlist}
          </div>
        </div>
      </div>
    </AtrProvider>
  );
}
