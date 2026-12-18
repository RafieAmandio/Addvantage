import { SkeletonPage, SkeletonPanel, SkeletonRows } from "@/components/ui/Skeleton";

export default function AdminLoading() {
  return (
    <SkeletonPage flush>
      <SkeletonPanel>
        <SkeletonRows count={8} rowClassName="h-8" />
      </SkeletonPanel>
    </SkeletonPage>
  );
}
