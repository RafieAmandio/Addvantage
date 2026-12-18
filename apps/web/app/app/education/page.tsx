import type { Metadata } from "next";
import { getProfile } from "@/lib/auth/session";
import { listVideos } from "@/features/videos/queries/videos";
import { RecordingsView } from "@/features/videos/components/RecordingsView";
import { VideoModulesLocked } from "@/features/videos/components/VideoModulesLocked";

export const metadata: Metadata = { title: "Video Modules" };
export const dynamic = "force-dynamic";

export default async function VideoModulesPage() {
  // Both start now; the list never reaches the page unless the profile has access.
  const [profile, videos] = await Promise.all([getProfile(), listVideos()]);
  const hasAccess = !!profile && (profile.tier === "vip" || profile.isAdmin);

  if (!hasAccess) return <VideoModulesLocked />;

  return <RecordingsView videos={videos} />;
}
