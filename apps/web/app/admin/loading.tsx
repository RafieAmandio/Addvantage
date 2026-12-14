import { IsoLoader } from "@/components/ui/IsoLoader";

export default function AdminLoading() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <IsoLoader />
    </div>
  );
}
