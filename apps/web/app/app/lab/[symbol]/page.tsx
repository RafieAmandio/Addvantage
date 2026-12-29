import type { Metadata } from "next";
import { LabEntry } from "@/features/method/components/LabEntry";
import { OpenLabs } from "@/features/method/components/OpenLabs";
import { isMockMode } from "@/lib/config/public";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const flat = (s: string) => s.replace("/", "").toUpperCase();

export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }): Promise<Metadata> {
  return { title: `${flat(decodeURIComponent((await params).symbol))} · Chart Lab` };
}

export default async function LabSymbolPage({ params }: { params: Promise<{ symbol: string }> }) {
  // The live chart is its own site, on the same login. This page is the demo version.
  if (!isMockMode()) return <OpenLabs />;
  return <LabEntry symbol={decodeURIComponent((await params).symbol)} />;
}
