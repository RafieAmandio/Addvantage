import { SkeletonChips, SkeletonPage, SkeletonPanel, SkeletonRows } from "@/components/ui/Skeleton";

export default function ReportsLoading() {
  return (
    <SkeletonPage>
      <SkeletonChips count={3} />
      <SkeletonPanel>
        <SkeletonRows count={6} rowClassName="h-11" />
      </SkeletonPanel>
    </SkeletonPage>
  );
}
