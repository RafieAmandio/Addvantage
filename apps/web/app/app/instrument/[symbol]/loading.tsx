import { Bone, SkeletonPage, SkeletonPanel, SkeletonRows } from "@/components/ui/Skeleton";

export default function InstrumentLoading() {
  return (
    <SkeletonPage>
      <SkeletonPanel title={false} className="grid gap-4 sm:p-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          <Bone className="h-3 w-32" />
          <Bone className="h-9 w-48" />
          <Bone className="h-4 w-64 max-w-full" />
        </div>
        <div className="space-y-3">
          <Bone className="h-3 w-24" />
          <Bone className="h-2 w-full rounded-full" />
          <Bone className="h-3 w-40" />
        </div>
      </SkeletonPanel>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <SkeletonPanel>
          <Bone className="h-[360px] w-full rounded-xl" />
        </SkeletonPanel>
        <SkeletonPanel>
          <SkeletonRows count={8} rowClassName="h-6" />
        </SkeletonPanel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <SkeletonPanel className="h-64" />
        <SkeletonPanel className="h-64" />
      </div>
    </SkeletonPage>
  );
}
