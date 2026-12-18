import { Bone, SkeletonPage, SkeletonPanel, SkeletonRows } from "@/components/ui/Skeleton";

/** Fallback for any /app route without its own skeleton: main column + 340px rail, the app's default layout. */
export default function AppLoading() {
  return (
    <SkeletonPage className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <SkeletonPanel>
          <Bone className="h-[280px] w-full rounded-xl" />
        </SkeletonPanel>
        <SkeletonPanel>
          <SkeletonRows count={5} />
        </SkeletonPanel>
      </div>
      <div className="hidden space-y-4 lg:block">
        <SkeletonPanel className="h-56" />
        <SkeletonPanel className="h-40" />
      </div>
    </SkeletonPage>
  );
}
