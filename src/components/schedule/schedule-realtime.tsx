"use client";

import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useRealtimeSubscriptions, type RealtimeSpec } from "@/lib/realtime/use-realtime";

/** Refreshes the schedule when the host's availability or upcoming bookings change. */
export function ScheduleRealtime({ userId }: { userId: string }) {
  const router = useRouter();
  const refresh = useCallback(() => router.refresh(), [router]);
  const specs = useMemo<RealtimeSpec[]>(
    () => [
      { table: "consultations", filter: `host_id=eq.${userId}` },
      { table: "availability_blocks", filter: `owner_id=eq.${userId}` },
    ],
    [userId],
  );
  useRealtimeSubscriptions("schedule", specs, refresh, 400);
  return null;
}
