import { Bone, SkeletonChips, SkeletonPage, SkeletonPanel, SkeletonRows } from "@/components/ui/Skeleton";

export default function HeatmapLoading() {
  return (
    <SkeletonPage className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <SkeletonPanel>
          <Bone className="h-[360px] w-full rounded-xl" />
        </SkeletonPanel>
        <SkeletonPanel>
          <SkeletonRows count={8} rowClassName="h-6" />
        </SkeletonPanel>
      </div>
      <div className="space-y-4">
        <SkeletonPanel>
          <SkeletonChips count={4} />
        </SkeletonPanel>
        <SkeletonPanel>
          <SkeletonChips count={6} />
        </SkeletonPanel>
      </div>
    </SkeletonPage>
  );
}
