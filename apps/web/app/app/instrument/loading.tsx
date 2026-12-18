import { Bone, SkeletonChips, SkeletonPage, SkeletonPanel } from "@/components/ui/Skeleton";

export default function InstrumentsLoading() {
  return (
    <SkeletonPage>
      <SkeletonChips count={6} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {Array.from({ length: 12 }).map((_, i) => (
          <SkeletonPanel key={i} title={false} className="h-[164px] gap-4">
            <div className="flex items-center gap-3">
              <Bone className="h-9 w-9 rounded-full" />
              <div className="space-y-2">
                <Bone className="h-3.5 w-20" />
                <Bone className="h-3 w-14" />
              </div>
            </div>
            <Bone className="h-6 w-28" />
            <Bone className="h-2 w-full rounded-full" />
          </SkeletonPanel>
        ))}
      </div>
    </SkeletonPage>
  );
}
