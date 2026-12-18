import { Bone, SkeletonChips, SkeletonPage, SkeletonPanel, SkeletonRows } from "@/components/ui/Skeleton";

export default function JournalReviewLoading() {
  return (
    <SkeletonPage>
      <SkeletonChips count={4} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <SkeletonPanel>
            <Bone className="h-[260px] w-full rounded-xl" />
          </SkeletonPanel>
          <SkeletonPanel>
            <SkeletonRows count={5} />
          </SkeletonPanel>
        </div>
        <div className="min-w-0 space-y-4">
          <SkeletonPanel className="h-48" />
          <SkeletonPanel className="h-40" />
        </div>
      </div>
    </SkeletonPage>
  );
}
