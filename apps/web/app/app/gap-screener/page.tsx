import type { Metadata } from "next";
import { apiGet } from "@/lib/api/client-server";
import type { GapScannerData } from "@/features/gap-screener/types";
import GapScreenerClient from "./GapScreenerClient";

export const metadata: Metadata = { title: "Gap Scanner" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function GapScreenerPage() {
  const initialData = await apiGet<GapScannerData>("/gap-screener/scanner").catch(() => null);
  return <GapScreenerClient initialData={initialData} />;
}
