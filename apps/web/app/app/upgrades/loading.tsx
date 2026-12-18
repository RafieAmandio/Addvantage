import { Bone, SkeletonPage, SkeletonPanel, SkeletonRows } from "@/components/ui/Skeleton";

export default function UpgradesLoading() {
  return (
    <SkeletonPage className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <SkeletonPanel>
          <SkeletonRows count={8} rowClassName="h-11" />
        </SkeletonPanel>
      </div>
      <div className="min-w-0 space-y-4">
        <SkeletonPanel>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <Bone className="h-3 w-16" />
                <Bone className="h-6 w-20" />
              </div>
            ))}
          </div>
        </SkeletonPanel>
        <SkeletonPanel>
          <SkeletonRows count={3} rowClassName="h-4" />
        </SkeletonPanel>
      </div>
    </SkeletonPage>
  );
}
