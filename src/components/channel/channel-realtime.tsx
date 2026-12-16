"use client";

import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useRealtimeSubscriptions, type RealtimeSpec } from "@/lib/realtime/use-realtime";

/**
 * Live updates for a channel: new messages refresh the thread query, while paper,
 * member, consultant and group changes refresh the server-rendered parts.
 */
export function ChannelRealtime({ groupId }: { groupId: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const refresh = useCallback(() => router.refresh(), [router]);

  const messageSpecs = useMemo<RealtimeSpec[]>(
    () => [{ table: "messages", event: "INSERT", filter: `group_id=eq.${groupId}` }],
    [groupId],
  );

  const refreshSpecs = useMemo<RealtimeSpec[]>(
    () => [
      { table: "paper_versions" },
      { table: "paper_views", event: "INSERT" },
      { table: "group_members", filter: `group_id=eq.${groupId}` },
      { table: "group_consultants", filter: `group_id=eq.${groupId}` },
      { table: "groups", event: "UPDATE", filter: `id=eq.${groupId}` },
    ],
    [groupId],
  );

  useRealtimeSubscriptions("channel-messages", messageSpecs, () => {
    qc.invalidateQueries({ queryKey: ["messages", groupId] });
  });

  useRealtimeSubscriptions("channel-refresh", refreshSpecs, refresh, 400);

  return null;
}
