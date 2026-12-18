export default function AdminPlanEditLoading() {
  return (
    <div className="grid motion-safe:animate-pulse gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="h-[560px] rounded-2xl bg-panel" />
      <div className="h-48 rounded-2xl bg-panel" />
    </div>
  );
}
