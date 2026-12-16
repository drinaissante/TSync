import { createClient } from "@/lib/supabase/server";
import type { ConsultationItem } from "@/lib/booking/types";
import type { NoteItem } from "@/components/bookings/consultation-detail";

const SELECT =
  "id, starts_at, duration_min, mode, room, meeting_link, link_source, join_code, status, host_id, requester_id, groups(name), host:profiles!consultations_host_id_fkey(full_name)";

/** Loads one consultation and its notes. RLS limits the result to participants and group staff. */
export async function loadConsultation(by: { id: string } | { joinCode: string }) {
  const supabase = await createClient();
  let query = supabase.from("consultations").select(SELECT);
  query = "id" in by ? query.eq("id", by.id) : query.eq("join_code", by.joinCode);
  const { data: row } = await query.maybeSingle();
  if (!row) return null;

  const { data: notes } = await supabase
    .from("consultation_notes")
    .select("id, body, created_at, author_id, profiles(full_name)")
    .eq("consultation_id", row.id)
    .order("created_at", { ascending: true })
    .limit(200);

  const item: ConsultationItem = {
    id: row.id,
    startsAt: row.starts_at,
    durationMin: row.duration_min,
    mode: row.mode,
    room: row.room,
    meetingLink: row.meeting_link,
    linkSource: row.link_source,
    joinCode: row.join_code,
    status: row.status,
    hostId: row.host_id,
    hostName: (row.host as unknown as { full_name: string } | null)?.full_name ?? "Host",
    requesterId: row.requester_id,
    groupName: (row.groups as unknown as { name: string } | null)?.name ?? "Group",
  };

  const initialNotes: NoteItem[] = (notes ?? []).map((n) => ({
    id: n.id,
    body: n.body,
    createdAt: n.created_at,
    authorId: n.author_id,
    authorName: (n.profiles as unknown as { full_name: string } | null)?.full_name ?? "Participant",
  }));

  return { item, initialNotes };
}
