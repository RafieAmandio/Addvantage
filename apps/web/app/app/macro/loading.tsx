import { Bone, SkeletonPage, SkeletonPanel } from "@/components/ui/Skeleton";

export default function MacroLoading() {
  return (
    <SkeletonPage>
      <div className="flex flex-wrap gap-2">
        <Bone className="h-7 w-36 rounded-full" />
        <Bone className="h-7 w-28 rounded-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <SkeletonPanel key={i} title={false} className="h-40 gap-3">
            <Bone className="h-3.5 w-16" />
            <Bone className="h-8 w-24" />
            <Bone className="h-3 w-32" />
          </SkeletonPanel>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <SkeletonPanel className="h-72" />
        <SkeletonPanel className="h-72" />
        <SkeletonPanel className="h-72" />
      </div>
      <SkeletonPanel className="h-48" />
      <SkeletonPanel className="h-80" />
    </SkeletonPage>
  );
}
