/** Building blocks for streaming fallbacks. Size each one to match the content it replaces. */

export function CardsSkeleton({ count = 4, className = "h-28" }: { count?: number; className?: string }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`skeleton ${className}`} />
      ))}
    </div>
  );
}

export function RowsSkeleton({ count = 3, className = "h-16" }: { count?: number; className?: string }) {
  return (
    <div className="grid gap-2">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`skeleton ${className}`} />
      ))}
    </div>
  );
}

export function CardSkeleton({ className = "h-64" }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

export function ListPageSkeleton({ rows = 3 }: { rows?: number }) {
  return <RowsSkeleton count={rows} className="h-20" />;
}

export function ChannelLoading() {
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]" aria-busy="true" aria-label="Loading channel">
      <div className="grid gap-4">
        <div className="grid gap-2">
          <div className="skeleton h-4 w-20" />
          <div className="skeleton h-8 w-1/2" />
          <div className="skeleton h-4 w-2/3" />
        </div>
        <div className="skeleton h-28 w-full" />
        <div className="skeleton h-96 w-full" />
      </div>
      <div className="grid content-start gap-4">
        <div className="skeleton h-56 w-full" />
        <div className="skeleton h-40 w-full" />
      </div>
    </div>
  );
}

export function DashboardLoading() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex items-end justify-between gap-3">
        <div className="grid gap-2">
          <div className="skeleton h-4 w-20" />
          <div className="skeleton h-8 w-56" />
        </div>
        <div className="skeleton h-10 w-48 rounded-full" />
      </div>
      <CardsSkeleton />
      <div className="grid gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="skeleton h-5 w-40" />
        <RowsSkeleton count={3} className="h-14" />
      </div>
    </div>
  );
}

export function ScheduleLoading() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading schedule">
      <div className="grid gap-2">
        <div className="skeleton h-8 w-40" />
        <div className="skeleton h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid gap-6">
          <CardSkeleton className="h-44" />
          <CardSkeleton className="h-40" />
          <CardSkeleton className="h-64" />
        </div>
        <CardSkeleton className="h-64" />
      </div>
    </div>
  );
}

export function BookingsLoading() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]" aria-busy="true" aria-label="Loading bookings">
      <div className="grid gap-4">
        <div className="grid gap-2">
          <div className="skeleton h-8 w-64" />
          <div className="skeleton h-4 w-80 max-w-full" />
        </div>
        <CardSkeleton className="h-96" />
      </div>
      <div className="grid content-start gap-3">
        <div className="skeleton h-5 w-40" />
        <RowsSkeleton count={3} className="h-28" />
      </div>
    </div>
  );
}

export function DetailLoading() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]" aria-busy="true" aria-label="Loading consultation">
      <CardSkeleton className="h-72" />
      <CardSkeleton className="h-96" />
    </div>
  );
}

export function ProfileLoading() {
  return (
    <div className="grid gap-6 lg:grid-cols-[20rem_1fr]" aria-busy="true" aria-label="Loading profile">
      <CardSkeleton className="h-52" />
      <div className="grid content-start gap-4">
        <CardSkeleton className="h-64" />
      </div>
    </div>
  );
}

export function FormLoading() {
  return (
    <div className="grid gap-4" aria-busy="true" aria-label="Loading form">
      <div className="grid gap-2 sm:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton h-16" />
        ))}
      </div>
      <div className="skeleton h-10 w-48" />
      <div className="skeleton h-40 w-full" />
      <div className="skeleton h-10 w-32" />
    </div>
  );
}
