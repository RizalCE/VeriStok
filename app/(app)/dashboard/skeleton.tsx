/** Placeholder saat dashboard sedang dimuat (state "Kondisi Loading" di desain FigCraft). */

function Bar({ className }: { className: string }) {
  return <div className={`rounded-lg bg-cream-50 ${className}`} />;
}

function KartuKpiSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-cream-100 bg-white p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Bar className="h-4 w-24" />
          <Bar className="h-9 w-16 bg-cream-100" />
        </div>
        <Bar className="size-10 rounded-xl" />
      </div>
      <Bar className="h-3.5 w-36" />
    </div>
  );
}

export default function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <div className="h-8 w-40 rounded-lg bg-cream-100" />
        <div className="h-4 w-56 rounded-lg bg-cream-50" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <KartuKpiSkeleton />
            <KartuKpiSkeleton />
            <KartuKpiSkeleton />
          </div>

          <div className="flex flex-col gap-5 rounded-2xl border border-cream-100 bg-white p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-col gap-2">
                <Bar className="h-5 w-40 bg-cream-100" />
                <Bar className="h-4 w-56" />
              </div>
              <Bar className="h-6 w-20 rounded-full" />
            </div>
            <Bar className="h-[208px] w-full rounded-xl" />
          </div>

          <div className="flex flex-col gap-4 rounded-2xl border border-cream-100 bg-white p-4">
            <div className="flex items-center justify-between gap-4">
              <Bar className="h-5 w-32 bg-cream-100" />
              <Bar className="h-4 w-24" />
            </div>
            <div className="flex flex-col gap-3">
              <Bar className="h-12 w-full" />
              <Bar className="h-12 w-full" />
              <Bar className="h-12 w-full" />
              <Bar className="h-12 w-full" />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-5 rounded-2xl border border-cream-100 bg-white p-4">
            <div className="flex flex-col gap-2">
              <Bar className="h-5 w-36 bg-cream-100" />
              <Bar className="h-4 w-44" />
            </div>
            <div className="mx-auto size-32 rounded-full" />
            <div className="flex flex-col gap-2.5">
              <Bar className="h-4 w-full" />
              <Bar className="h-4 w-full" />
              <Bar className="h-4 w-full" />
            </div>
          </div>

          <div className="flex flex-col gap-4 rounded-2xl border border-cream-100 bg-white p-4">
            <Bar className="h-5 w-40 bg-cream-100" />
            <div className="flex flex-col gap-3">
              <Bar className="h-36 w-full" />
              <Bar className="h-36 w-full" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
