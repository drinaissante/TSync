"use client";

import { InvitesList } from "@/components/invites/invites-list";
import { ListPageSkeleton } from "@/components/ui/skeletons";
import { useInvitesQuery } from "@/lib/query/workspace";
import { useInvitesRealtime } from "@/lib/realtime/workspace-realtime";

export function InvitesLive({ profileId }: { profileId: string }) {
  const { data, isPending, isError } = useInvitesQuery(profileId);
  useInvitesRealtime(profileId);

  if (isPending) return <ListPageSkeleton rows={3} />;
  if (isError) return <p className="text-sm text-danger">Could not load invite links. Try again in a moment.</p>;
  return <InvitesList invites={data ?? []} profileId={profileId} />;
}
