import type { Metadata } from "next";
import { RecapView } from "@/features/recap/RecapView";

export const metadata: Metadata = { title: "2026 Recap" };

export default function RecapPage() {
  return <RecapView />;
}
