import { Bone, SkeletonPage, SkeletonPanel, SkeletonRows } from "@/components/ui/Skeleton";

export default function JournalLoading() {
  return (
    <SkeletonPage>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Bone className="h-9 w-48 rounded-full" />
        <Bone className="h-7 w-24" />
        <Bone className="h-7 w-40" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-4">
          <SkeletonPanel>
            <SkeletonRows count={4} rowClassName="h-14" />
          </SkeletonPanel>
          <SkeletonPanel>
            <SkeletonRows count={5} />
          </SkeletonPanel>
        </div>
        <SkeletonPanel className="h-[420px]" />
      </div>
    </SkeletonPage>
  );
}
