import type { Metadata } from "next";
import { apiGet } from "@/lib/api/client-server";
import type { AtrScannerData } from "@/features/atr/types";
import AtrClient from "./AtrClient";

export const metadata: Metadata = { title: "ATR Daily Levels" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AtrPage() {
  const initialData = await apiGet<AtrScannerData>("/atr/scanner").catch(() => null);
  return <AtrClient initialData={initialData} />;
}
