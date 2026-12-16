import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { ScheduleEditor, type AvailabilityRow, type HostedBooking } from "@/components/schedule/schedule-editor";
import { ScheduleLoading } from "@/components/ui/skeletons";
import { ScheduleRealtime } from "@/components/schedule/schedule-realtime";

export const metadata = { title: "Schedule" };

export default async function SchedulePage() {
  await connection();
  const me = await getCurrentUser();
  if (!me || (me.role !== "adviser" && me.role !== "co_adviser" && me.role !== "consultant")) notFound();

  return (
    <div className="grid gap-6">
      <ScheduleRealtime userId={me.id} />
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Schedule</h1>
        <p className="text-sm text-muted">Set the weekly times students can book. Busy blocks take time out of them.</p>
      </header>
      <Suspense fallback={<ScheduleLoading />}>
        <ScheduleLoader userId={me.id} />
      </Suspense>
    </div>
  );
}

async function ScheduleLoader({ userId }: { userId: string }) {
  const supabase = await createClient();

  const [profileRes, availRes, hostedRes] = await Promise.all([
    supabase.from("profiles").select("timezone, timezone_auto, booking_buffer_min").eq("id", userId).single(),
    supabase
      .from("availability_blocks")
      .select("id, kind, source, day_of_week, start_time, end_time, label")
      .eq("owner_id", userId)
      .order("day_of_week")
      .order("start_time"),
    supabase
      .from("consultations")
      .select("id, starts_at, duration_min, mode, room, link_source, status, groups(name), requester:profiles!consultations_requester_id_fkey(full_name)")
      .eq("host_id", userId)
      .eq("status", "booked")
      .gte("starts_at", new Date().toISOString())
      .order("starts_at")
      .limit(50),
  ]);

  const availability: AvailabilityRow[] = (availRes.data ?? []).map((a) => ({
    id: a.id,
    kind: a.kind as AvailabilityRow["kind"],
    source: a.source as AvailabilityRow["source"],
    dayOfWeek: a.day_of_week,
    startTime: String(a.start_time).slice(0, 5),
    endTime: String(a.end_time).slice(0, 5),
    label: a.label,
  }));

  const hosted: HostedBooking[] = (hostedRes.data ?? []).map((c) => ({
    id: c.id,
    startsAt: c.starts_at,
    durationMin: c.duration_min,
    mode: c.mode as HostedBooking["mode"],
    room: c.room,
    linkSource: c.link_source as HostedBooking["linkSource"],
    groupName: (c.groups as unknown as { name: string } | null)?.name ?? "Group",
    requesterName: (c.requester as unknown as { full_name: string } | null)?.full_name ?? "Student",
  }));

  return (
    <ScheduleEditor
      userId={userId}
      initialTimezone={profileRes.data?.timezone ?? "UTC"}
      initialTimezoneAuto={profileRes.data?.timezone_auto ?? true}
      initialBuffer={profileRes.data?.booking_buffer_min ?? 10}
      availability={availability}
      hosted={hosted}
    />
  );
}
