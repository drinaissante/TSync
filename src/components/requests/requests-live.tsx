"use client";

import { RequestInbox } from "@/components/requests/request-inbox";
import { ListPageSkeleton } from "@/components/ui/skeletons";
import { useRequestsQuery } from "@/lib/query/workspace";
import { useRequestsRealtime } from "@/lib/realtime/workspace-realtime";

export function RequestsLive({ profileId, isFaculty }: { profileId: string; isFaculty: boolean }) {
  const { data, isPending, isError } = useRequestsQuery(profileId, isFaculty);
  useRequestsRealtime(profileId, isFaculty);

  if (isPending) return <ListPageSkeleton rows={3} />;
  if (isError) return <p className="text-sm text-danger">Could not load requests. Try again in a moment.</p>;
  return <RequestInbox requests={data ?? []} isFaculty={isFaculty} profileId={profileId} />;
}
