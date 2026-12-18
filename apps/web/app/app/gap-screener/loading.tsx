import { Bone, SkeletonPage, SkeletonPanel, SkeletonRows } from "@/components/ui/Skeleton";

export default function GapScreenerLoading() {
  return (
    <SkeletonPage className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <SkeletonPanel>
        <SkeletonRows count={10} rowClassName="h-6" />
      </SkeletonPanel>
      <div className="space-y-4">
        <SkeletonPanel>
          <div className="grid grid-cols-3 gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <Bone className="h-3 w-12" />
                <Bone className="h-6 w-16" />
              </div>
            ))}
          </div>
        </SkeletonPanel>
        <SkeletonPanel>
          <SkeletonRows count={4} rowClassName="h-4" />
        </SkeletonPanel>
      </div>
    </SkeletonPage>
  );
}
