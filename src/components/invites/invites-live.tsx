"use client";

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeSubscriptions, type RealtimeSpec } from "@/lib/realtime/use-realtime";
import { InvitesList, type InviteRow } from "@/components/invites/invites-list";
import { ListPageSkeleton } from "@/components/ui/skeletons";

export function InvitesLive({ profileId }: { profileId: string }) {
  const qc = useQueryClient();
  const queryKey = useMemo(() => ["invites", profileId] as const, [profileId]);

  const { data, isPending, isError } = useQuery({
    queryKey,
    staleTime: 60 * 1000,
    queryFn: async (): Promise<InviteRow[]> => {
      const { data, error } = await createClient()
        .from("invite_links")
        .select("id, target_role, target_sub_role, max_uses, use_count, expires_at, revoked_at, created_at, groups(name)")
        .eq("created_by", profileId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []).map((i: {
        id: string; target_role: string; target_sub_role: string | null; max_uses: number; use_count: number;
        expires_at: string; revoked_at: string | null; created_at: string; groups: unknown;
      }) => ({
        id: i.id,
        targetRole: i.target_role as InviteRow["targetRole"],
        targetSubRole: i.target_sub_role as InviteRow["targetSubRole"],
        maxUses: i.max_uses,
        useCount: i.use_count,
        expiresAt: i.expires_at,
        revokedAt: i.revoked_at,
        createdAt: i.created_at,
        groupName: (i.groups as unknown as { name: string } | null)?.name ?? "Group",
      }));
    },
  });

  const specs = useMemo<RealtimeSpec[]>(
    () => [{ table: "invite_links", filter: `created_by=eq.${profileId}` }],
    [profileId],
  );
  useRealtimeSubscriptions("invites", specs, () => qc.invalidateQueries({ queryKey: ["invites", profileId] }));

  if (isPending) return <ListPageSkeleton rows={3} />;
  if (isError) return <p className="text-sm text-danger">Could not load invite links. Try again in a moment.</p>;
  return <InvitesList invites={data ?? []} />;
}
