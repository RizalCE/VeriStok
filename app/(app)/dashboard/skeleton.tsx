/** Placeholder dashboard selagi data dimuat (state "Sedang memuat"). */
function Bar({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-surface-muted ${className ?? ""}`} />;
}

export default function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex min-w-0 flex-col gap-3.5 xl:col-span-8">
        <section className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-[1.44fr_1fr_1fr]">
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex h-full flex-col justify-between gap-3 rounded-lg border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <Bar className="h-4 w-24" />
                <Bar className="size-12 rounded-md" />
              </div>
              <Bar className="h-8 w-16" />
              <Bar className="h-3 w-full" />
            </div>
          ))}
        </section>

        <section className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-2">
              <Bar className="h-5 w-40" />
              <Bar className="h-3 w-56" />
            </div>
            <Bar className="h-6 w-32 rounded-full" />
          </div>
          <Bar className="h-[220px] w-full" />
        </section>

        <section className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
          <Bar className="h-5 w-32" />
          <div className="flex flex-col gap-3">
            {[0, 1, 2, 3].map((index) => (
              <Bar key={index} className="h-10 w-full" />
            ))}
          </div>
        </section>
      </div>

      <div className="flex min-w-0 flex-col gap-4 xl:col-span-4">
        <section className="flex shrink-0 flex-col gap-3 rounded-lg border border-border bg-surface p-5">
          <Bar className="h-5 w-36" />
          <Bar className="size-28 rounded-full" />
          <div className="flex flex-col gap-2 border-t border-border pt-2">
            {[0, 1, 2].map((index) => (
              <Bar key={index} className="h-4 w-full" />
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5">
          <Bar className="h-5 w-40" />
          <div className="flex flex-col gap-2.5">
            {[0, 1].map((index) => (
              <Bar key={index} className="h-24 w-full" />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
