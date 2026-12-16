"use client";

import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";

export type GroupRow = { id: string; name: string; thesis_title: string };

export const GROUPS_QUERY_KEY = ["groups-list"] as const;

/**
 * Shared groups query used by the channels list and the bookings page. Cached for 3 minutes
 * and refetched when realtime reports a group, member, or consultant change.
 */
export function useGroupsQuery() {
  return useQuery({
    queryKey: GROUPS_QUERY_KEY,
    staleTime: 3 * 60 * 1000,
    queryFn: async (): Promise<GroupRow[]> => {
      const { data, error } = await createClient()
        .from("groups")
        .select("id, name, thesis_title")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as GroupRow[];
    },
  });
}
