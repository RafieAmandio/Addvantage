import { Bone, SkeletonChips, SkeletonPage, SkeletonPanel } from "@/components/ui/Skeleton";

export default function IntelLoading() {
  return (
    <SkeletonPage className="flex flex-col gap-4 lg:h-[calc(100vh-64px)]">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Bone className="h-10 w-full rounded-full sm:w-72" />
        <SkeletonChips count={4} />
        <SkeletonChips count={3} />
      </div>
      <SkeletonPanel title={false} className="h-[60vh] min-h-[360px] lg:h-auto lg:min-h-0 lg:flex-1" />
    </SkeletonPage>
  );
}
