"use client";

import { ConsultationList } from "@/components/bookings/consultation-list";
import { RowsSkeleton } from "@/components/ui/skeletons";
import { useBookingsQuery } from "@/lib/query/workspace";
import { useBookingsRealtime } from "@/lib/realtime/workspace-realtime";

export function MyConsultations({ profileId }: { profileId: string }) {
  const { data, isPending, isError } = useBookingsQuery(profileId);
  useBookingsRealtime(profileId);

  if (isPending) return <RowsSkeleton count={3} className="h-28" />;
  if (isError) return <p className="text-sm text-danger">Could not load consultations. Try again in a moment.</p>;
  return <ConsultationList items={data ?? []} viewerId={profileId} />;
}
