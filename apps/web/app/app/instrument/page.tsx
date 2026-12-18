import type { Metadata } from "next";
import { listTimelineEvents } from "@/features/timeline/queries/timeline";
import { timelineEventToCalendarEvent } from "@/features/calendar/lib/fromTimeline";
import { apiGet } from "@/lib/api/client-server";
import type { AtrScannerData } from "@/features/atr/types";
import type { RsiTableData } from "@/features/heatmap/types";
import InstrumentsClient from "./InstrumentsClient";

export const metadata: Metadata = { title: "Instruments" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function InstrumentsPage() {
  const now = Date.now();
  // Next 24h of releases, so each card can say whether it is a time to act.
  const [events, atr, rsi] = await Promise.all([
    listTimelineEvents({
      kinds: ["macro"],
      from: new Date(now).toISOString(),
      to: new Date(now + 24 * 3600_000).toISOString(),
      limit: 300,
    }).catch(() => []),
    apiGet<AtrScannerData>("/atr/scanner").catch(() => null),
    apiGet<RsiTableData>("/rsi/heatmap?interval=all").catch(() => null),
  ]);
  return <InstrumentsClient events={events.map(timelineEventToCalendarEvent)} initialAtr={atr} initialRsi={rsi} />;
}
