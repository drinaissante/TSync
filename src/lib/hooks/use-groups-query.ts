"use client";

import { queryKeys } from "@/lib/query/keys";
import { useChannelsQuery } from "@/lib/query/channels";

/** Shared channels query, re-exported under the old name for the booking form. */
export const GROUPS_QUERY_KEY = queryKeys.channels;

export function useGroupsQuery() {
  return useChannelsQuery();
}
