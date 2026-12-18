import { Bone, SkeletonPage, SkeletonPanel } from "@/components/ui/Skeleton";

export default function SettingsLoading() {
  return (
    <SkeletonPage className="grid items-start gap-4 lg:grid-cols-2">
      <SkeletonPanel>
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Bone key={i} className="h-11 w-full rounded-xl" />
          ))}
          <Bone className="h-10 w-36 rounded-full" />
        </div>
      </SkeletonPanel>
      <SkeletonPanel>
        <Bone className="h-6 w-full" />
      </SkeletonPanel>
    </SkeletonPage>
  );
}
