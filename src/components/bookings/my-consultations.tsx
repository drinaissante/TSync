"use client";

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeSubscriptions, type RealtimeSpec } from "@/lib/realtime/use-realtime";
import { ConsultationList } from "@/components/bookings/consultation-list";
import { RowsSkeleton } from "@/components/ui/skeletons";
import type { ConsultationItem } from "@/lib/booking/types";

export function MyConsultations({ profileId }: { profileId: string }) {
  const qc = useQueryClient();
  const queryKey = useMemo(() => ["my-consultations", profileId] as const, [profileId]);

  const { data, isPending, isError } = useQuery({
    queryKey,
    staleTime: 2 * 60 * 1000,
    queryFn: async (): Promise<ConsultationItem[]> => {
      const { data, error } = await createClient()
        .from("consultations")
        .select(
          "id, starts_at, duration_min, mode, room, meeting_link, link_source, join_code, status, host_id, requester_id, groups(name), host:profiles!consultations_host_id_fkey(full_name)",
        )
        .or(`requester_id.eq.${profileId},host_id.eq.${profileId}`)
        .order("starts_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []).map((c: {
        id: string; starts_at: string; duration_min: number; mode: "face_to_face" | "online"; room: string | null;
        meeting_link: string | null; link_source: "pasted" | "internal" | null; join_code: string | null;
        status: "booked" | "cancelled"; host_id: string; requester_id: string; groups: unknown; host: unknown;
      }) => ({
        id: c.id,
        startsAt: c.starts_at,
        durationMin: c.duration_min,
        mode: c.mode,
        room: c.room,
        meetingLink: c.meeting_link,
        linkSource: c.link_source,
        joinCode: c.join_code,
        status: c.status,
        hostId: c.host_id,
        hostName: (c.host as unknown as { full_name: string } | null)?.full_name ?? "Host",
        requesterId: c.requester_id,
        groupName: (c.groups as unknown as { name: string } | null)?.name ?? "Group",
      }));
    },
  });

  const specs = useMemo<RealtimeSpec[]>(
    () => [
      { table: "consultations", filter: `requester_id=eq.${profileId}` },
      { table: "consultations", filter: `host_id=eq.${profileId}` },
    ],
    [profileId],
  );
  useRealtimeSubscriptions("my-consultations", specs, () => {
    qc.invalidateQueries({ queryKey: ["my-consultations", profileId] });
    qc.invalidateQueries({ queryKey: ["booking-slots"] });
  });

  if (isPending) return <RowsSkeleton count={3} className="h-28" />;
  if (isError) return <p className="text-sm text-danger">Could not load consultations. Try again in a moment.</p>;
  return <ConsultationList items={data ?? []} viewerId={profileId} />;
}
