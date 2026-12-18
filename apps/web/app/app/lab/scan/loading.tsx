import { Bone, SkeletonPage, SkeletonPanel, SkeletonRows } from "@/components/ui/Skeleton";

export default function LabScanLoading() {
  return (
    <SkeletonPage>
      <Bone className="h-4 w-full max-w-2xl" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <SkeletonPanel>
          <SkeletonRows count={8} />
        </SkeletonPanel>
        <SkeletonPanel className="h-64" />
      </div>
    </SkeletonPage>
  );
}
