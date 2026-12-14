import { IsoLoader } from "@/components/ui/IsoLoader";

export default function AppLoading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <IsoLoader />
    </div>
  );
}
