import { apiGet } from "@/lib/api/client-server";
import { isMockMode } from "@/lib/config/public";
import type { BtcSnapshot } from "./types";

export async function getBtcCycle(): Promise<BtcSnapshot | null> {
  if (isMockMode()) return (await import("@/lib/mock/btc-cycle.json")).default as unknown as BtcSnapshot;
  try {
    return await apiGet<BtcSnapshot | null>("/btc-cycle");
  } catch {
    return null;
  }
}
