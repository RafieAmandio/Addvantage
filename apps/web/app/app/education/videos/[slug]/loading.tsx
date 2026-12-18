import { Bone, SkeletonPage, SkeletonPanel } from "@/components/ui/Skeleton";

export default function VideoLoading() {
  return (
    <SkeletonPage>
      <Bone className="h-5 w-32" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Bone className="aspect-video w-full rounded-2xl" />
        <SkeletonPanel title={false} className="gap-3 lg:self-start">
          <Bone className="h-3 w-24" />
          <Bone className="h-6 w-4/5" />
          <Bone className="h-3 w-40" />
          <Bone className="h-16 w-full" />
        </SkeletonPanel>
      </div>
    </SkeletonPage>
  );
}
