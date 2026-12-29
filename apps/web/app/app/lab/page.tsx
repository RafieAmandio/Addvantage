import type { Metadata } from "next";
import { LabEntry } from "@/features/method/components/LabEntry";
import { OpenLabs } from "@/features/method/components/OpenLabs";
import { isMockMode } from "@/lib/config/public";

export const metadata: Metadata = { title: "Chart Lab" };
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function LabPage() {
  // The live chart is its own site, on the same login. This page is the demo version.
  if (!isMockMode()) return <OpenLabs />;
  return <LabEntry />;
}
