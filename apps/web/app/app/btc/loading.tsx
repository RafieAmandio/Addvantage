import { Bone, SkeletonPage, SkeletonPanel } from "@/components/ui/Skeleton";

export default function BtcLoading() {
  return (
    <SkeletonPage className="gap-6 lg:flex lg:items-start">
      <div className="mb-4 space-y-3 lg:mb-0 lg:w-52 lg:shrink-0">
        <Bone className="h-[72px] w-full rounded-xl" />
        <div className="flex gap-1 lg:flex-col">
          {Array.from({ length: 6 }).map((_, i) => (
            <Bone key={i} className="h-11 w-24 shrink-0 rounded-xl lg:w-full" />
          ))}
        </div>
      </div>
      <div className="grid min-w-0 flex-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <SkeletonPanel className="h-52" />
          <SkeletonPanel className="h-40" />
        </div>
        <SkeletonPanel className="h-[416px] lg:col-span-5" />
        <SkeletonPanel className="h-72 lg:col-span-12" />
      </div>
    </SkeletonPage>
  );
}
