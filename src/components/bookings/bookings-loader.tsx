"use client";

import { useGroupsQuery } from "@/lib/hooks/use-groups-query";
import { BookingPanel } from "@/components/bookings/booking-panel";

/**
 * Loads the groups for the booking form from the shared channels cache so the page never
 * waits on Supabase.
 */
export function BookingsLoader({ profileId }: { profileId: string }) {
  const { data, isPending, isError } = useGroupsQuery();

  if (isPending) {
    return (
      <div className="grid gap-4" aria-hidden="true">
        <div className="skeleton h-10 w-48" />
        <div className="grid gap-2 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="skeleton h-16" />
          ))}
        </div>
        <div className="skeleton h-24 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4 text-sm text-danger">
        Could not load your groups. Check your connection and try again.
      </p>
    );
  }

  const groups = [...(data ?? [])].sort((a, b) => a.name.localeCompare(b.name)).map((g) => ({ id: g.id, name: g.name }));
  if (groups.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
        You need access to a thesis group before booking.
      </p>
    );
  }

  return <BookingPanel groups={groups} profileId={profileId} />;
}
