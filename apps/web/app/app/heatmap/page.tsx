import { apiGet } from "@/lib/api/client-server";
import type { RsiHeatmapData, RsiTableData } from "@/features/heatmap/types";
import HeatmapClient from "./HeatmapClient";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function HeatmapPage() {
  // 4h matches the client's default timeframe.
  const [chart, table] = await Promise.all([
    apiGet<RsiHeatmapData>("/rsi/heatmap?interval=4h").catch(() => null),
    apiGet<RsiTableData>("/rsi/heatmap?interval=all").catch(() => null),
  ]);
  return <HeatmapClient initialChart={chart} initialTable={table} />;
}
