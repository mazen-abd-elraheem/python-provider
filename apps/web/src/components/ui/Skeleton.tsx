"use client";

export function SkeletonBlock({ className = "" }: { className?: string }) {
  return <div className={`studio-skeleton rounded-md ${className}`} />;
}

export function IdeWorkbenchSkeleton() {
  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#090D16] text-slate-100">
      <div className="flex h-14 items-center justify-between border-b border-white/[0.08] bg-[#0F172A]/80 px-4 backdrop-blur-[12px]">
        <div className="flex items-center gap-3">
          <SkeletonBlock className="h-7 w-7 rounded-lg" />
          <SkeletonBlock className="h-4 w-36" />
          <SkeletonBlock className="h-6 w-28 rounded-full" />
        </div>
        <div className="flex items-center gap-2">
          <SkeletonBlock className="h-8 w-24 rounded-lg" />
          <SkeletonBlock className="h-8 w-28 rounded-lg" />
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="hidden w-64 shrink-0 flex-col gap-3 border-r border-white/[0.08] bg-[#0F172A]/60 p-4 md:flex">
          <SkeletonBlock className="h-4 w-24" />
          <SkeletonBlock className="h-8 w-full" />
          <SkeletonBlock className="h-8 w-full" />
          <SkeletonBlock className="h-8 w-5/6" />
          <div className="mt-4 space-y-2">
            <SkeletonBlock className="h-3 w-20" />
            <SkeletonBlock className="h-14 w-full rounded-lg" />
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
          <div className="flex gap-2">
            <SkeletonBlock className="h-8 w-28" />
            <SkeletonBlock className="h-8 w-32" />
          </div>
          <SkeletonBlock className="h-full w-full rounded-xl" />
        </div>

        <div className="hidden w-[42%] shrink-0 flex-col gap-3 border-l border-white/[0.08] bg-[#0F172A]/40 p-4 lg:flex">
          <div className="flex gap-2">
            <SkeletonBlock className="h-8 w-24" />
            <SkeletonBlock className="h-8 w-28" />
            <SkeletonBlock className="h-8 w-24" />
          </div>
          <SkeletonBlock className="h-40 w-full rounded-xl" />
          <SkeletonBlock className="h-56 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function DashboardGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          className="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#0F172A]/80 p-5"
        >
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-5 w-40" />
            <SkeletonBlock className="h-5 w-16 rounded-full" />
          </div>
          <SkeletonBlock className="h-4 w-full" />
          <SkeletonBlock className="h-4 w-3/4" />
          <div className="mt-2 flex items-center justify-between pt-2">
            <SkeletonBlock className="h-4 w-28" />
            <SkeletonBlock className="h-8 w-20 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

