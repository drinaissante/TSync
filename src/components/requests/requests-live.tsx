"use client";

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeSubscriptions, type RealtimeSpec } from "@/lib/realtime/use-realtime";
import { RequestInbox, type InboxRequest } from "@/components/requests/request-inbox";
import { ListPageSkeleton } from "@/components/ui/skeletons";

export function requestsQueryKey(profileId: string) {
  return ["requests", profileId] as const;
}

export function RequestsLive({ profileId, isFaculty }: { profileId: string; isFaculty: boolean }) {
  const qc = useQueryClient();
  const { data, isPending, isError } = useQuery({
    queryKey: ["requests", profileId],
    staleTime: 60 * 1000,
    queryFn: async () => {
      const supabase = createClient();
      const query = supabase
        .from("access_requests")
        .select("id, kind, requester_name, requester_email, group_name, thesis_title, abstract, member_names, status, decision_note, group_id, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      const { data, error } = isFaculty
        ? await query.eq("target_profile_id", profileId)
        : await query.eq("requester_profile_id", profileId);
      if (error) throw error;

      return (data ?? []).map((r: {
        id: string; kind: string; requester_name: string; requester_email: string; group_name: string;
        thesis_title: string; abstract: string; member_names: string[] | null; status: string;
        decision_note: string; group_id: string | null; created_at: string;
      }): InboxRequest => ({
        id: r.id,
        kind: r.kind as InboxRequest["kind"],
        requesterName: r.requester_name,
        requesterEmail: r.requester_email,
        groupName: r.group_name,
        thesisTitle: r.thesis_title,
        abstract: r.abstract,
        members: r.member_names ?? [],
        status: r.status as InboxRequest["status"],
        decisionNote: r.decision_note,
        groupId: r.group_id,
        createdAt: r.created_at,
      }));
    },
  });

  const specs = useMemo<RealtimeSpec[]>(
    () => [{ table: "access_requests", filter: `target_profile_id=eq.${profileId}` }],
    [profileId],
  );
  useRealtimeSubscriptions("requests-inbox", specs, () => qc.invalidateQueries({ queryKey: ["requests", profileId] }));

  // Consultants also watch requests they sent (and the group consultant status they change).
  const ownSpecs = useMemo<RealtimeSpec[]>(
    () =>
      isFaculty
        ? []
        : [
            { table: "access_requests", filter: `requester_profile_id=eq.${profileId}` },
            { table: "group_consultants", filter: `consultant_id=eq.${profileId}` },
          ],
    [isFaculty, profileId],
  );
  useRealtimeSubscriptions("requests-own", ownSpecs, () => qc.invalidateQueries({ queryKey: ["requests", profileId] }));

  if (isPending) return <ListPageSkeleton rows={3} />;
  if (isError) return <p className="text-sm text-danger">Could not load requests. Try again in a moment.</p>;
  return <RequestInbox requests={data ?? []} isFaculty={isFaculty} />;
}
