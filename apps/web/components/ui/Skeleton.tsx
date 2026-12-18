import { cn } from "@/lib/cn";

/**
 * Page-shaped loading skeletons for route loading.tsx files.
 * Geometry mirrors Panel (surface rounded-2xl bg-panel p-5, 40px title block) so the swap to real content does not shift.
 * The pulse is motion-safe only; under reduced motion the skeleton sits still.
 */

/** One placeholder shape. Size it with className (h-*, w-*, rounded-*). */
export function Bone({ className }: { className?: string }) {
  return <div aria-hidden className={cn("rounded bg-raised", className)} />;
}

/** Root of every route skeleton: announces "Loading" once to screen readers and pulses the whole page as one. */
export function SkeletonPage({
  className = "space-y-4",
  label = "Loading",
  flush = false,
  children,
}: {
  className?: string;
  label?: string;
  /** Drop the app's page gutter (px-4 pb-10 sm:px-6), e.g. inside the admin shell which pads itself. */
  flush?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={cn(!flush && "px-4 pb-10 sm:px-6", "motion-safe:animate-pulse", className)}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Panel stand-in. `title` draws the 40px title + sub block Panel renders; pass `title={false}` for bare blocks. */
export function SkeletonPanel({
  title = true,
  className,
  children,
}: {
  title?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div aria-hidden className={cn("surface flex min-w-0 flex-col rounded-2xl bg-panel p-5", className)}>
      {title && (
        <div className="mb-4 h-10 space-y-2 pt-1">
          <Bone className="h-3.5 w-36" />
          <Bone className="h-3 w-56 max-w-full" />
        </div>
      )}
      {children}
    </div>
  );
}

/** A stack of list rows separated like the app's divide-y lists. */
export function SkeletonRows({ count = 6, rowClassName = "h-10" }: { count?: number; rowClassName?: string }) {
  return (
    <div className="divide-y divide-white/[0.07]">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="py-2.5 first:pt-0">
          <Bone className={cn("w-full", rowClassName)} />
        </div>
      ))}
    </div>
  );
}

/** Row of pill chips (filters, tabs, zone toggles). */
export function SkeletonChips({ count = 5, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {Array.from({ length: count }).map((_, i) => (
        <Bone key={i} className={cn("h-7 rounded-full", i % 2 ? "w-20" : "w-14")} />
      ))}
    </div>
  );
}
