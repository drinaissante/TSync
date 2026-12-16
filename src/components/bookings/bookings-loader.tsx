"use client";

import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRealtimeSubscriptions, type RealtimeSpec } from "@/lib/realtime/use-realtime";
import { GROUPS_QUERY_KEY, useGroupsQuery } from "@/lib/hooks/use-groups-query";
import { BookingPanel } from "@/components/bookings/booking-panel";

/**
 * Loads the groups for the booking form on the client so the page itself never waits on
 * Supabase. Shares the groups cache with the channels list.
 */
export function BookingsLoader() {
  const qc = useQueryClient();
  const { data, isPending, isError } = useGroupsQuery();

  const specs = useMemo<RealtimeSpec[]>(
    () => [{ table: "groups" }, { table: "group_members" }, { table: "group_consultants" }],
    [],
  );
  useRealtimeSubscriptions("bookings-groups", specs, () => qc.invalidateQueries({ queryKey: GROUPS_QUERY_KEY }));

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
        Could not load your groups. Check your connection and reload to try again.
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

  return <BookingPanel groups={groups} />;
}
