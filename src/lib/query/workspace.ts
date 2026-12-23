"use client";

import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { queryKeys } from "@/lib/query/keys";
import type { ConsultationItem } from "@/lib/booking/types";
import type { AccountRole, FacultyCapability, Role } from "@/lib/types";

export type AvailabilityRow = {
  id: string;
  kind: "available" | "busy";
  source: "manual" | "ai";
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  label: string;
};

export type HostedBooking = {
  id: string;
  startsAt: string;
  durationMin: number;
  mode: "face_to_face" | "online";
  room: string | null;
  linkSource: "pasted" | "internal" | null;
  groupName: string;
  requesterName: string;
};

/* ---------- requests ---------- */

export type RequestRow = {
  id: string;
  kind: "adviser_request" | "consultant_request";
  requesterName: string;
  requesterEmail: string;
  groupName: string;
  thesisTitle: string;
  abstract: string;
  members: string[];
  status: "pending" | "accepted" | "rejected";
  decisionNote: string;
  groupId: string | null;
  createdAt: string;
};

export function mapRequest(r: {
  id: string; kind: string; requester_name: string; requester_email: string; group_name: string;
  thesis_title: string; abstract: string; member_names: string[] | null; status: string;
  decision_note: string; group_id: string | null; created_at: string;
}): RequestRow {
  return {
    id: r.id,
    kind: r.kind as RequestRow["kind"],
    requesterName: r.requester_name,
    requesterEmail: r.requester_email,
    groupName: r.group_name,
    thesisTitle: r.thesis_title,
    abstract: r.abstract,
    members: r.member_names ?? [],
    status: r.status as RequestRow["status"],
    decisionNote: r.decision_note,
    groupId: r.group_id,
    createdAt: r.created_at,
  };
}

export async function fetchRequests(profileId: string, isFaculty: boolean): Promise<RequestRow[]> {
  const supabase = createClient();
  let query = supabase
    .from("access_requests")
    .select("id, kind, requester_name, requester_email, group_name, thesis_title, abstract, member_names, status, decision_note, group_id, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  query = isFaculty ? query.eq("target_profile_id", profileId) : query.eq("requester_profile_id", profileId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map(mapRequest);
}

export function useRequestsQuery(profileId: string, isFaculty: boolean) {
  return useQuery({
    queryKey: queryKeys.requests(profileId, isFaculty ? "inbox" : "sent"),
    staleTime: 60_000,
    queryFn: () => fetchRequests(profileId, isFaculty),
  });
}

/* ---------- faculty capabilities, role requests & approvals ---------- */

export type FacultyRequestRow = {
  id: string;
  profileId: string;
  requestedRole: FacultyCapability;
  status: "pending" | "approved" | "rejected";
  note: string;
  decisionNote: string;
  decidedAt: string | null;
  createdAt: string;
};

export type AdminFacultyRequestRow = FacultyRequestRow & {
  requesterName: string;
  requesterEmail: string;
};

type RawFacultyRequest = {
  id: string;
  profile_id: string;
  requested_role: string;
  status: string;
  note: string | null;
  decision_note: string | null;
  decided_at: string | null;
  created_at: string;
};

function toCapability(value: string): FacultyCapability {
  return value === "co_adviser" ? "co_adviser" : value === "consultant" ? "consultant" : "adviser";
}

export function mapFacultyRequest(row: RawFacultyRequest): FacultyRequestRow {
  return {
    id: row.id,
    profileId: row.profile_id,
    requestedRole: toCapability(row.requested_role),
    status: row.status === "approved" ? "approved" : row.status === "rejected" ? "rejected" : "pending",
    note: row.note ?? "",
    decisionNote: row.decision_note ?? "",
    decidedAt: row.decided_at ?? null,
    createdAt: row.created_at,
  };
}

export async function fetchFacultyRequest(id: string): Promise<FacultyRequestRow | null> {
  const { data, error } = await createClient()
    .from("faculty_role_requests")
    .select("id, profile_id, requested_role, status, note, decision_note, decided_at, created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? mapFacultyRequest(data as RawFacultyRequest) : null;
}

export async function fetchFacultyRequests(profileId: string): Promise<FacultyRequestRow[]> {
  const { data, error } = await createClient()
    .from("faculty_role_requests")
    .select("id, profile_id, requested_role, status, note, decision_note, decided_at, created_at")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return ((data ?? []) as RawFacultyRequest[]).map(mapFacultyRequest);
}

export function useFacultyRequestsQuery(profileId: string) {
  return useQuery({
    queryKey: queryKeys.facultyRequests(profileId),
    staleTime: 60_000,
    queryFn: () => fetchFacultyRequests(profileId),
  });
}

export async function fetchFacultyCapabilities(profileId: string): Promise<FacultyCapability[]> {
  const { data, error } = await createClient()
    .from("faculty_capabilities")
    .select("capability")
    .eq("profile_id", profileId);
  if (error) throw error;
  const list = ((data ?? []) as { capability: string }[])
    .map((row) => row.capability)
    .filter((value): value is FacultyCapability =>
      value === "adviser" || value === "co_adviser" || value === "consultant",
    );
  return list.sort((a, b) => a.localeCompare(b));
}

export function useFacultyCapabilitiesQuery(profileId: string) {
  return useQuery({
    queryKey: queryKeys.facultyCapabilities(profileId),
    staleTime: 60_000,
    queryFn: () => fetchFacultyCapabilities(profileId),
  });
}

export async function resolveRequester(profileId: string): Promise<{ name: string; email: string }> {
  const { data } = await createClient()
    .from("profiles")
    .select("full_name, email")
    .eq("id", profileId)
    .maybeSingle();
  return {
    name: (data as { full_name: string } | null)?.full_name ?? "Faculty member",
    email: (data as { email: string } | null)?.email ?? "",
  };
}

export async function fetchAdminFacultyRequests(): Promise<AdminFacultyRequestRow[]> {
  const { data, error } = await createClient()
    .from("faculty_role_requests")
    .select(
      "id, profile_id, requested_role, status, note, decision_note, decided_at, created_at, profiles!faculty_role_requests_profile_id_fkey(full_name, email)",
    )
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return ((data ?? []) as (RawFacultyRequest & { profiles: unknown })[]).map((row) => {
    const base = mapFacultyRequest(row);
    const profile = row.profiles as { full_name?: string; email?: string } | null;
    return {
      ...base,
      requesterName: profile?.full_name ?? "Faculty member",
      requesterEmail: profile?.email ?? "",
    };
  });
}

export function useAdminFacultyRequestsQuery() {
  return useQuery({
    queryKey: queryKeys.adminFacultyRequests,
    staleTime: 30_000,
    queryFn: fetchAdminFacultyRequests,
  });
}

/* ---------- invite links ---------- */

export type InviteRow = {
  id: string;
  targetRole: Role;
  targetSubRole: "leader" | "member" | null;
  maxUses: number;
  useCount: number;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  groupName: string;
};

export async function fetchInvites(profileId: string): Promise<InviteRow[]> {
  const { data, error } = await createClient()
    .from("invite_links")
    .select("id, target_role, target_sub_role, max_uses, use_count, expires_at, revoked_at, created_at, groups(name)")
    .eq("created_by", profileId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []).map((i: {
    id: string; target_role: string; target_sub_role: "leader" | "member" | null; max_uses: number;
    use_count: number; expires_at: string; revoked_at: string | null; created_at: string; groups: unknown;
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
}

export function useInvitesQuery(profileId: string) {
  return useQuery({
    queryKey: queryKeys.invites(profileId),
    staleTime: 60_000,
    queryFn: () => fetchInvites(profileId),
  });
}

/* ---------- consultations ---------- */

const CONSULT_SELECT =
  "id, starts_at, duration_min, mode, room, meeting_link, link_source, join_code, status, host_id, requester_id, groups(name), host:profiles!consultations_host_id_fkey(full_name)";

type ConsultRow = {
  id: string; starts_at: string; duration_min: number; mode: "face_to_face" | "online"; room: string | null;
  meeting_link: string | null; link_source: "pasted" | "internal" | null; join_code: string | null;
  status: "booked" | "cancelled"; host_id: string; requester_id: string; groups: unknown; host: unknown;
};

export function mapConsultation(c: ConsultRow): ConsultationItem {
  return {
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
  };
}

export async function fetchConsultations(profileId: string): Promise<ConsultationItem[]> {
  const { data, error } = await createClient()
    .from("consultations")
    .select(CONSULT_SELECT)
    .or(`requester_id.eq.${profileId},host_id.eq.${profileId}`)
    .order("starts_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []).map((c: unknown) => mapConsultation(c as ConsultRow));
}

export function useBookingsQuery(profileId: string) {
  return useQuery({
    queryKey: queryKeys.bookings(profileId),
    staleTime: 60_000,
    queryFn: () => fetchConsultations(profileId),
  });
}

export async function fetchConsultation(id: string): Promise<ConsultationItem | null> {
  const { data, error } = await createClient().from("consultations").select(CONSULT_SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? mapConsultation(data as unknown as ConsultRow) : null;
}

export async function fetchConsultationByCode(code: string): Promise<ConsultationItem | null> {
  const { data, error } = await createClient().from("consultations").select(CONSULT_SELECT).eq("join_code", code).maybeSingle();
  if (error) throw error;
  if (!data || data.link_source !== "internal") return null;
  return mapConsultation(data as unknown as ConsultRow);
}

export function useConsultationQuery(id: string) {
  return useQuery({ queryKey: queryKeys.booking(id), staleTime: 60_000, queryFn: () => fetchConsultation(id) });
}

export function useJoinConsultationQuery(code: string) {
  return useQuery({ queryKey: queryKeys.join(code), staleTime: 60_000, queryFn: () => fetchConsultationByCode(code) });
}

export type NoteRow = { id: string; body: string; createdAt: string; authorId: string; authorName: string };

export async function fetchNotes(consultationId: string): Promise<NoteRow[]> {
  const { data, error } = await createClient()
    .from("consultation_notes")
    .select("id, body, created_at, author_id, profiles(full_name)")
    .eq("consultation_id", consultationId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data ?? []).map((n: { id: string; body: string; created_at: string; author_id: string; profiles: unknown }) => ({
    id: n.id,
    body: n.body,
    createdAt: n.created_at,
    authorId: n.author_id,
    authorName: (n.profiles as unknown as { full_name: string } | null)?.full_name ?? "Participant",
  }));
}

export function useNotesQuery(consultationId: string) {
  return useQuery({ queryKey: queryKeys.notes(consultationId), staleTime: 60_000, queryFn: () => fetchNotes(consultationId) });
}

/* ---------- schedule ---------- */

export type ScheduleBundle = {
  timezone: string;
  timezoneAuto: boolean;
  bufferMin: number;
  availability: AvailabilityRow[];
  hosted: HostedBooking[];
};

export async function fetchSchedule(profileId: string): Promise<ScheduleBundle> {
  const supabase = createClient();
  const [profileRes, availRes, hostedRes] = await Promise.all([
    supabase.from("profiles").select("timezone, timezone_auto, booking_buffer_min").eq("id", profileId).single(),
    supabase
      .from("availability_blocks")
      .select("id, kind, source, day_of_week, start_time, end_time, label")
      .eq("owner_id", profileId)
      .order("day_of_week")
      .order("start_time"),
    supabase
      .from("consultations")
      .select("id, starts_at, duration_min, mode, room, link_source, status, groups(name), requester:profiles!consultations_requester_id_fkey(full_name)")
      .eq("host_id", profileId)
      .eq("status", "booked")
      .gte("starts_at", new Date().toISOString())
      .order("starts_at")
      .limit(50),
  ]);
  if (profileRes.error) throw profileRes.error;
  if (availRes.error) throw availRes.error;
  if (hostedRes.error) throw hostedRes.error;

  return {
    timezone: profileRes.data?.timezone ?? "UTC",
    timezoneAuto: profileRes.data?.timezone_auto ?? true,
    bufferMin: profileRes.data?.booking_buffer_min ?? 10,
    availability: (availRes.data ?? []).map((a: {
      id: string; kind: string; source: string; day_of_week: number; start_time: string; end_time: string; label: string;
    }): AvailabilityRow => ({
      id: a.id,
      kind: a.kind as AvailabilityRow["kind"],
      source: a.source as AvailabilityRow["source"],
      dayOfWeek: a.day_of_week,
      startTime: String(a.start_time).slice(0, 5),
      endTime: String(a.end_time).slice(0, 5),
      label: a.label,
    })),
    hosted: (hostedRes.data ?? []).map((c: {
      id: string; starts_at: string; duration_min: number; mode: string; room: string | null;
      link_source: string | null; groups: unknown; requester: unknown;
    }): HostedBooking => ({
      id: c.id,
      startsAt: c.starts_at,
      durationMin: c.duration_min,
      mode: c.mode as HostedBooking["mode"],
      room: c.room,
      linkSource: c.link_source as HostedBooking["linkSource"],
      groupName: (c.groups as unknown as { name: string } | null)?.name ?? "Group",
      requesterName: (c.requester as unknown as { full_name: string } | null)?.full_name ?? "Student",
    })),
  };
}

export function useScheduleQuery(profileId: string) {
  return useQuery({ queryKey: queryKeys.schedule(profileId), staleTime: 60_000, queryFn: () => fetchSchedule(profileId) });
}

/* ---------- profile ---------- */

export type ProfileBundle = {
  fullName: string;
  timezone: string;
  bufferMin: number;
  timezoneAuto: boolean;
  badge: string | null;
  thesisGroups: { id: string; name: string; thesisTitle: string; subRole: string; teammates: { name: string; subRole: string }[] }[];
  staffGroups: { id: string; name: string; thesis_title: string }[];
};

export async function fetchProfileView(profileId: string, role: Role): Promise<ProfileBundle> {
  const supabase = createClient();
  const [profileRes, membershipsRes, staffRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, timezone, booking_buffer_min, timezone_auto")
      .eq("id", profileId)
      .maybeSingle(),
    supabase.from("group_members").select("group_id, sub_role, groups(id, name, thesis_title)").eq("profile_id", profileId),
    supabase.from("groups").select("id, name, thesis_title").or(`adviser_id.eq.${profileId},co_adviser_id.eq.${profileId}`),
  ]);
  if (profileRes.error) throw profileRes.error;
  if (membershipsRes.error) throw membershipsRes.error;
  if (staffRes.error) throw staffRes.error;

  const profileRow = (profileRes.data ?? null) as {
    full_name: string;
    timezone: string;
    booking_buffer_min: number;
    timezone_auto: boolean;
  } | null;

  const rows = (membershipsRes.data ?? []) as { group_id: string; sub_role: string; groups: unknown }[];
  const groupIds = rows.map((m) => m.group_id);
  const teammatesByGroup: Record<string, { name: string; subRole: string }[]> = {};
  if (groupIds.length > 0) {
    const { data: mates, error } = await supabase
      .from("group_members")
      .select("group_id, sub_role, profiles(full_name)")
      .in("group_id", groupIds);
    if (error) throw error;
    for (const m of (mates ?? []) as { group_id: string; sub_role: string; profiles: unknown }[]) {
      const list = teammatesByGroup[m.group_id] ?? [];
      list.push({
        name: (m.profiles as unknown as { full_name: string } | null)?.full_name ?? "Member",
        subRole: m.sub_role,
      });
      teammatesByGroup[m.group_id] = list;
    }
  }

  const thesisGroups = rows.map((m) => {
    const g = m.groups as unknown as { id: string; name: string; thesis_title: string } | null;
    return {
      id: g?.id ?? "",
      name: g?.name ?? "Group",
      thesisTitle: g?.thesis_title ?? "",
      subRole: m.sub_role,
      teammates: teammatesByGroup[m.group_id] ?? [],
    };
  });
  const first = thesisGroups[0];
  const badge = first ? (first.subRole === "leader" ? "Leader" : "Member") : null;
  void role;
  return {
    fullName: profileRow?.full_name ?? "",
    timezone: profileRow?.timezone ?? "UTC",
    bufferMin: profileRow?.booking_buffer_min ?? 10,
    timezoneAuto: profileRow?.timezone_auto ?? true,
    badge,
    thesisGroups,
    staffGroups: (staffRes.data ?? []) as { id: string; name: string; thesis_title: string }[],
  };
}

export function useProfileViewQuery(profileId: string, role: Role) {
  return useQuery({
    queryKey: queryKeys.profile(profileId),
    staleTime: 5 * 60_000,
    queryFn: () => fetchProfileView(profileId, role),
  });
}

export async function fetchAccepting(profileId: string) {
  const { data, error } = await createClient().from("profiles").select("accepting_requests").eq("id", profileId).single();
  if (error) throw error;
  return data.accepting_requests ?? true;
}

export function useAcceptingQuery(profileId: string) {
  return useQuery({
    queryKey: queryKeys.profileBasics(profileId),
    staleTime: 60_000,
    queryFn: () => fetchAccepting(profileId),
  });
}

/* ---------- users (admin) ---------- */

export type AdminUserRow = {
  id: string;
  name: string;
  email: string;
  role: AccountRole;
  createdAt: string;
  memberships: { group_id: string; group_name: string; relation: string; status: string }[];
};

export async function fetchUsers(search: string): Promise<AdminUserRow[]> {
  const { data, error } = await createClient().rpc("admin_list_users");
  if (error) throw error;
  const rows: AdminUserRow[] = (data ?? []).map((row: {
    user_id: string; user_name: string; user_email: string; user_role: string;
    user_created_at: string; user_memberships: AdminUserRow["memberships"] | null;
  }) => ({
    id: row.user_id,
    name: row.user_name,
    email: row.user_email,
    role: row.user_role === "faculty" ? "faculty" : "advisee",
    createdAt: row.user_created_at,
    memberships: row.user_memberships ?? [],
  }));
  const q = search.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
}

export function useUsersQuery(search: string) {
  return useQuery({ queryKey: queryKeys.users(search), staleTime: 60_000, queryFn: () => fetchUsers(search) });
}
