import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { BookingPanel } from "@/components/bookings/booking-panel";
import { ConsultationList } from "@/components/bookings/consultation-list";
import type { ConsultationItem, GroupOption } from "@/lib/booking/types";
import { RowsSkeleton } from "@/components/ui/skeletons";

export const metadata = { title: "Bookings" };

export default async function BookingsPage() {
  await connection();
  const me = await getCurrentUser();
  if (!me) notFound();
  const supabase = await createClient();

  const { data: groupRows } = await supabase.from("groups").select("id, name").order("name");
  const groups: GroupOption[] = (groupRows ?? []).map((g) => ({ id: g.id, name: g.name }));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <section className="grid gap-4 min-w-0">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Book a consultation</h1>
          <p className="text-sm text-muted">Times are shown in your timezone. Hosts from your team appear first.</p>
        </header>
        {groups.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
            You need access to a thesis group before booking.
          </p>
        ) : (
          <BookingPanel groups={groups} />
        )}
      </section>
      <aside className="min-w-0">
        <h2 className="mb-3 text-sm font-semibold">Your consultations</h2>
        <Suspense fallback={<RowsSkeleton count={3} className="h-28" />}>
          <MyConsultations profileId={me.id} />
        </Suspense>
      </aside>
    </div>
  );
}

async function MyConsultations({ profileId }: { profileId: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("consultations")
    .select(
      "id, starts_at, duration_min, mode, room, meeting_link, link_source, join_code, status, host_id, requester_id, groups(name), host:profiles!consultations_host_id_fkey(full_name)",
    )
    .or(`requester_id.eq.${profileId},host_id.eq.${profileId}`)
    .order("starts_at", { ascending: false })
    .limit(100);

  const items: ConsultationItem[] = (data ?? []).map((c) => ({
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

  return <ConsultationList items={items} viewerId={profileId} />;
}
