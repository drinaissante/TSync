"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeHandlers, type ChangePayload, type RealtimeHandler } from "@/lib/realtime/subscribe";
import { queryKeys } from "@/lib/query/keys";
import type { ChannelBundle, PaperBundle } from "@/lib/query/channels";
import type { ChannelMessage } from "@/components/channel/message-thread";
import type { ConsultationItem } from "@/lib/booking/types";
import type { PaperVersion } from "@/components/channel/pinned-paper";
import type { AvailabilityRow, HostedBooking } from "@/components/schedule/schedule-editor";
import type { Role } from "@/lib/types";
import {
  fetchConsultation,
  mapFacultyRequest,
  mapRequest,
  resolveRequester,
  type AdminFacultyRequestRow,
  type FacultyRequestRow,
  type InviteRow,
  type NoteRow,
  type RequestRow,
  type ScheduleBundle,
} from "@/lib/query/workspace";

/* ---------- cache helpers (patch by id, never refetch the list) ---------- */

function upsertById<T extends { id: string }>(list: T[] | undefined, row: T): T[] {
  const base = list ?? [];
  const idx = base.findIndex((x) => x.id === row.id);
  if (idx === -1) return [...base, row];
  const next = base.slice();
  next[idx] = row;
  return next;
}

function sortMessages(list: ChannelMessage[]) {
  return list.slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function resolveProfile(profileId: string): Promise<{ name: string; role: Role } | null> {
  const { data } = await createClient().from("profiles").select("full_name, role").eq("id", profileId).maybeSingle();
  if (!data) return null;
  return { name: data.full_name, role: data.role as Role };
}

async function resolveName(qc: QueryClient, channelId: string, profileId: string, fallback = "Member") {
  const channel = qc.getQueryData<ChannelBundle | null>(queryKeys.channel(channelId));
  const known = channel?.members.find((m) => m.id === profileId)?.name;
  if (known) return known;
  const p = await resolveProfile(profileId);
  return p?.name ?? fallback;
}

/* ---------- channel + messages + members ---------- */

export function useChannelRealtime(channelId: string) {
  const qc = useQueryClient();

  const handlers: RealtimeHandler[] = [
    {
      table: "messages",
      filter: `group_id=eq.${channelId}`,
      onRow: async (p: ChangePayload) => {
        const key = queryKeys.messages(channelId);
        if (p.eventType === "INSERT") {
          const row = p.new as { id: string; author_id: string; body: string; created_at: string };
          const authorName = await resolveName(qc, channelId, row.author_id);
          const msg: ChannelMessage = { id: row.id, body: row.body, createdAt: row.created_at, authorId: row.author_id, authorName };
          qc.setQueryData<ChannelMessage[]>(key, (prev = []) => {
            const cleaned = prev.filter((m) => !(m.pending && m.authorId === msg.authorId && m.body === msg.body));
            return sortMessages(upsertById(cleaned, msg));
          });
        } else if (p.eventType === "UPDATE") {
          const row = p.new as { id: string; author_id: string; body: string; created_at: string };
          qc.setQueryData<ChannelMessage[]>(key, (prev = []) => {
            const existing = prev.find((m) => m.id === row.id);
            if (!existing) return prev;
            return sortMessages(upsertById(prev, { ...existing, body: row.body }));
          });
        } else {
          const id = (p.old as { id?: string }).id;
          if (id) qc.setQueryData<ChannelMessage[]>(key, (prev = []) => prev.filter((m) => m.id !== id));
        }
      },
    },
    {
      table: "groups",
      event: "UPDATE",
      filter: `id=eq.${channelId}`,
      onRow: (p) => {
        const row = p.new as { id: string; name?: string; thesis_title?: string; share_slug?: string };
        qc.setQueryData<ChannelBundle | null>(queryKeys.channel(channelId), (prev) => {
          if (!prev) return prev;
          return { ...prev, group: { ...prev.group, ...row } };
        });
        qc.setQueryData<{ id: string; name: string; thesis_title: string }[]>(queryKeys.channels, (prev) =>
          prev?.map((c) => (c.id === row.id ? { ...c, name: row.name ?? c.name, thesis_title: row.thesis_title ?? c.thesis_title } : c)),
        );
      },
    },
    {
      table: "group_members",
      filter: `group_id=eq.${channelId}`,
      onRow: async (p) => {
        const key = queryKeys.channel(channelId);
        if (p.eventType === "DELETE") {
          const pid = (p.old as { profile_id?: string }).profile_id;
          if (pid) qc.setQueryData<ChannelBundle | null>(key, (prev) => (prev ? { ...prev, members: prev.members.filter((m) => m.id !== pid) } : prev));
          return;
        }
        const row = p.new as { profile_id: string; sub_role: string };
        const existing = qc.getQueryData<ChannelBundle | null>(key)?.members.find((m) => m.id === row.profile_id);
        const info = existing ?? (await resolveProfile(row.profile_id).then((x) => x && { id: row.profile_id, name: x.name, role: x.role }));
        if (!info) return;
        const member = { id: row.profile_id, name: info.name, role: info.role, subRole: row.sub_role as "leader" | "member" };
        qc.setQueryData<ChannelBundle | null>(key, (prev) => (prev ? { ...prev, members: upsertById(prev.members, member) } : prev));
      },
    },
    {
      table: "group_consultants",
      filter: `group_id=eq.${channelId}`,
      onRow: async (p) => {
        const key = queryKeys.channel(channelId);
        const row = (p.eventType === "DELETE" ? p.old : p.new) as { consultant_id: string; status?: string };
        if (!row.consultant_id) return;
        const info = await resolveProfile(row.consultant_id);
        if (!info) return;
        const accepted = p.eventType !== "DELETE" && (p.new as { status?: string }).status === "accepted";
        qc.setQueryData<ChannelBundle | null>(key, (prev) => {
          if (!prev) return prev;
          const others = prev.consultants.filter((n) => n !== info.name);
          return { ...prev, consultants: accepted ? [...others, info.name] : others };
        });
      },
    },
  ];

  useRealtimeHandlers(`channel:${channelId}`, handlers);
}

/* ---------- pinned paper + receipts ---------- */

export function usePaperRealtime(channelId: string, paperId: string | null, latestVersionId: string | null) {
  const qc = useQueryClient();
  const handlers: RealtimeHandler[] = [];

  if (paperId) {
    handlers.push({
      table: "paper_versions",
      filter: `paper_id=eq.${paperId}`,
      onRow: async (p: ChangePayload) => {
        const key = queryKeys.paper(channelId);
        if (p.eventType === "DELETE") {
          const id = (p.old as { id?: string }).id;
          if (!id) return;
          qc.setQueryData<PaperBundle>(key, (prev) => {
            if (!prev) return prev;
            const wasLatest = prev.versions[0]?.id === id;
            return { ...prev, versions: prev.versions.filter((v) => v.id !== id), receipts: wasLatest ? [] : prev.receipts };
          });
          return;
        }
        const row = p.new as {
          id: string; version_no: number; storage_path: string | null; external_url: string | null;
          notes: string; change_summary: string | null; created_at: string; submitted_at: string | null; uploaded_by: string;
        };
        const uploadedBy = await resolveName(qc, channelId, row.uploaded_by, "Member");
        const version: PaperVersion = {
          id: row.id,
          versionNo: row.version_no,
          kind: row.storage_path ? "file" : "link",
          storagePath: row.storage_path,
          externalUrl: row.external_url,
          notes: row.notes,
          changeSummary: row.change_summary ?? null,
          createdAt: row.created_at,
          submittedAt: row.submitted_at,
          uploadedBy,
        };
        qc.setQueryData<PaperBundle>(key, (prev) => {
          if (!prev) return prev;
          const prevLatest = prev.versions[0];
          const versions = upsertById(prev.versions, version).sort((a, b) => b.versionNo - a.versionNo);
          const nowLatest = versions[0];
          const changedLatest = prevLatest?.id !== nowLatest?.id;
          return { ...prev, versions, receipts: changedLatest ? [] : prev.receipts };
        });
      },
    });
  }

  if (latestVersionId) {
    handlers.push({
      table: "paper_views",
      event: "INSERT",
      filter: `version_id=eq.${latestVersionId}`,
      onRow: async (p) => {
        const row = p.new as { viewer_id: string; version_id: string; viewed_at: string };
        if (row.version_id !== latestVersionId) return;
        const name = await resolveName(qc, channelId, row.viewer_id, "Staff");
        qc.setQueryData<PaperBundle>(queryKeys.paper(channelId), (prev) => {
          if (!prev || prev.versions[0]?.id !== latestVersionId) return prev;
          const others = prev.receipts.filter((r) => r.viewerId !== row.viewer_id);
          return { ...prev, receipts: [{ viewerId: row.viewer_id, viewerName: name, viewedAt: row.viewed_at }, ...others] };
        });
      },
    });
  }

  useRealtimeHandlers(`paper:${channelId}`, handlers);
}

/* ---------- requests ---------- */

export function useRequestsRealtime(profileId: string, isFaculty: boolean) {
  const qc = useQueryClient();
  const scope = isFaculty ? "inbox" : "sent";
  const key = queryKeys.requests(profileId, scope);
  const filter = isFaculty ? `target_profile_id=eq.${profileId}` : `requester_profile_id=eq.${profileId}`;

  const handlers: RealtimeHandler[] = [
    {
      table: "access_requests",
      filter,
      onRow: (p) => {
        if (p.eventType === "DELETE") {
          const id = (p.old as { id?: string }).id;
          if (id) qc.setQueryData<RequestRow[]>(key, (prev = []) => prev.filter((r) => r.id !== id));
          return;
        }
        const row = mapRequest(p.new as Parameters<typeof mapRequest>[0]);
        qc.setQueryData<RequestRow[]>(key, (prev = []) => upsertById(prev, row).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      },
    },
  ];

  // Consultants also watch the requests they sent (and their consultant status changes).
  if (!isFaculty) {
    handlers.push({
      table: "access_requests",
      filter: `requester_profile_id=eq.${profileId}`,
      onRow: (p) => {
        if (p.eventType === "DELETE") {
          const id = (p.old as { id?: string }).id;
          if (id) qc.setQueryData<RequestRow[]>(key, (prev = []) => prev.filter((r) => r.id !== id));
          return;
        }
        const row = mapRequest(p.new as Parameters<typeof mapRequest>[0]);
        qc.setQueryData<RequestRow[]>(key, (prev = []) => upsertById(prev, row).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      },
    });
  }

  useRealtimeHandlers(`requests:${profileId}:${scope}`, handlers);
}

/* ---------- faculty role requests & capabilities ---------- */

export function useFacultyRequestsRealtime(profileId: string) {
  const qc = useQueryClient();
  const key = queryKeys.facultyRequests(profileId);
  const handlers: RealtimeHandler[] = [
    {
      table: "faculty_role_requests",
      filter: `profile_id=eq.${profileId}`,
      onRow: (p) => {
        if (p.eventType === "DELETE") {
          const id = (p.old as { id?: string }).id;
          if (id) qc.setQueryData<FacultyRequestRow[]>(key, (prev = []) => prev.filter((r) => r.id !== id));
          return;
        }
        const row = mapFacultyRequest(p.new as Parameters<typeof mapFacultyRequest>[0]);
        qc.setQueryData<FacultyRequestRow[]>(key, (prev = []) =>
          upsertById(
            prev.filter(
              (r) => !(r.id.startsWith("temp-") && r.requestedRole === row.requestedRole && r.note === row.note),
            ),
            row,
          ).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      },
    },
  ];
  useRealtimeHandlers(`faculty-requests:${profileId}`, handlers);
}

export function useFacultyCapabilitiesRealtime(profileId: string) {
  const qc = useQueryClient();
  const key = queryKeys.facultyCapabilities(profileId);
  const handlers: RealtimeHandler[] = [
    {
      table: "faculty_capabilities",
      filter: `profile_id=eq.${profileId}`,
      onRow: (p) => {
        if (p.eventType === "DELETE") {
          const capability = (p.old as { capability?: string }).capability;
          if (!capability) return;
          qc.setQueryData<string[]>(key, (prev = []) => prev.filter((c) => c !== capability));
          return;
        }
        const capability = (p.new as { capability?: string }).capability;
        if (!capability) return;
        qc.setQueryData<string[]>(key, (prev = []) =>
          prev.includes(capability) ? prev : [...prev, capability].sort((a, b) => a.localeCompare(b)),
        );
      },
    },
  ];
  useRealtimeHandlers(`faculty-capabilities:${profileId}`, handlers);
}

export function useAdminFacultyRequestsRealtime() {
  const qc = useQueryClient();
  const key = queryKeys.adminFacultyRequests;
  const handlers: RealtimeHandler[] = [
    {
      table: "faculty_role_requests",
      onRow: async (p) => {
        if (p.eventType === "DELETE") {
          const id = (p.old as { id?: string }).id;
          if (id) qc.setQueryData<AdminFacultyRequestRow[]>(key, (prev = []) => prev.filter((r) => r.id !== id));
          return;
        }
        const base = mapFacultyRequest(p.new as Parameters<typeof mapFacultyRequest>[0]);
        const existing = qc.getQueryData<AdminFacultyRequestRow[]>(key)?.find((r) => r.profileId === base.profileId);
        const info = existing
          ? { name: existing.requesterName, email: existing.requesterEmail }
          : await resolveRequester(base.profileId);
        const row: AdminFacultyRequestRow = {
          ...base,
          requesterName: info.name,
          requesterEmail: info.email,
        };
        qc.setQueryData<AdminFacultyRequestRow[]>(key, (prev = []) =>
          upsertById(
            prev.filter((r) => !(r.id.startsWith("temp-") && r.profileId === row.profileId && r.requestedRole === row.requestedRole)),
            row,
          ).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      },
    },
  ];
  useRealtimeHandlers("admin-faculty-requests", handlers);
}

/* ---------- invite links ---------- */

export function useInvitesRealtime(profileId: string) {
  const qc = useQueryClient();
  const key = queryKeys.invites(profileId);

  const handlers: RealtimeHandler[] = [
    {
      table: "invite_links",
      filter: `created_by=eq.${profileId}`,
      onRow: async (p) => {
        if (p.eventType === "DELETE") {
          const id = (p.old as { id?: string }).id;
          if (id) qc.setQueryData<InviteRow[]>(key, (prev = []) => prev.filter((i) => i.id !== id));
          return;
        }
        const row = p.new as {
          id: string; group_id: string; target_role: string; target_sub_role: "leader" | "member" | null;
          max_uses: number; use_count: number; expires_at: string; revoked_at: string | null; created_at: string;
        };
        const existing = qc.getQueryData<InviteRow[]>(key)?.find((i) => i.id === row.id);
        let groupName = existing?.groupName;
        if (!groupName) {
          const { data } = await createClient().from("groups").select("name").eq("id", row.group_id).maybeSingle();
          groupName = data?.name ?? "Group";
        }
        const invite: InviteRow = {
          id: row.id,
          targetRole: row.target_role as InviteRow["targetRole"],
          targetSubRole: row.target_sub_role,
          maxUses: row.max_uses,
          useCount: row.use_count,
          expiresAt: row.expires_at,
          revokedAt: row.revoked_at,
          createdAt: row.created_at,
          groupName: groupName ?? "Group",
        };
        qc.setQueryData<InviteRow[]>(key, (prev = []) => upsertById(prev, invite).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      },
    },
  ];

  useRealtimeHandlers(`invites:${profileId}`, handlers);
}

/* ---------- consultations ---------- */

export function useBookingsRealtime(profileId: string) {
  const qc = useQueryClient();
  const key = queryKeys.bookings(profileId);

  const apply = async (p: ChangePayload) => {
    if (p.eventType === "DELETE") {
      const id = (p.old as { id?: string }).id;
      if (id) qc.setQueryData<ConsultationItem[]>(key, (prev = []) => prev.filter((c) => c.id !== id));
      return;
    }
    const id = (p.new as { id?: string }).id;
    if (!id) return;
    const item = await fetchConsultation(id);
    if (!item) {
      qc.setQueryData<ConsultationItem[]>(key, (prev = []) => prev.filter((c) => c.id !== id));
      return;
    }
    qc.setQueryData<ConsultationItem[]>(key, (prev = []) =>
      upsertById(prev, item).sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    );
  };

  const handlers: RealtimeHandler[] = [
    { table: "consultations", filter: `requester_id=eq.${profileId}`, onRow: apply },
    { table: "consultations", filter: `host_id=eq.${profileId}`, onRow: apply },
  ];

  useRealtimeHandlers(`bookings:${profileId}`, handlers);
}

export function useConsultationDetailRealtime(consultationId: string) {
  const qc = useQueryClient();
  const handlers: RealtimeHandler[] = [
    {
      table: "consultations",
      filter: `id=eq.${consultationId}`,
      onRow: async (p) => {
        if (p.eventType === "DELETE") {
          qc.setQueryData<ConsultationItem | null>(queryKeys.booking(consultationId), null);
          return;
        }
        const item = await fetchConsultation(consultationId);
        if (item) {
          qc.setQueryData(queryKeys.booking(consultationId), item);
          qc.setQueriesData<ConsultationItem | null>({ queryKey: ["join"] }, (old) => (old && old.id === consultationId ? item : old));
        }
      },
    },
    {
      table: "consultation_notes",
      filter: `consultation_id=eq.${consultationId}`,
      onRow: async (p) => {
        const key = queryKeys.notes(consultationId);
        if (p.eventType === "DELETE") {
          const id = (p.old as { id?: string }).id;
          if (id) qc.setQueryData<NoteRow[]>(key, (prev = []) => prev.filter((n) => n.id !== id));
          return;
        }
        const row = p.new as { id: string; author_id: string; body: string; created_at: string };
        const info = await resolveProfile(row.author_id);
        const note: NoteRow = {
          id: row.id,
          body: row.body,
          createdAt: row.created_at,
          authorId: row.author_id,
          authorName: info?.name ?? "Participant",
        };
        qc.setQueryData<NoteRow[]>(key, (prev = []) =>
          upsertById(
            prev.filter((n) => !(n.id.startsWith("temp-") && n.authorId === note.authorId && n.body === note.body)),
            note,
          ).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        );
      },
    },
  ];

  useRealtimeHandlers(`consultation:${consultationId}`, handlers);
}

/* ---------- schedule ---------- */

export function useScheduleRealtime(profileId: string) {
  const qc = useQueryClient();
  const key = queryKeys.schedule(profileId);
  const toAvail = (r: Record<string, unknown>): AvailabilityRow => ({
    id: r.id as string,
    kind: r.kind as AvailabilityRow["kind"],
    source: r.source as AvailabilityRow["source"],
    dayOfWeek: r.day_of_week as number,
    startTime: String(r.start_time).slice(0, 5),
    endTime: String(r.end_time).slice(0, 5),
    label: (r.label as string) ?? "",
  });
  const sortAvail = (list: AvailabilityRow[]) => list.slice().sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));

  const applyHosted = async (p: ChangePayload) => {
    if (p.eventType === "DELETE") {
      const id = (p.old as { id?: string }).id;
      if (id) {
        qc.setQueryData<ScheduleBundle>(key, (prev) => (prev ? { ...prev, hosted: prev.hosted.filter((h) => h.id !== id) } : prev));
      }
      return;
    }
    const id = (p.new as { id?: string }).id;
    if (!id) return;
    const item = await fetchConsultation(id);
    qc.setQueryData<ScheduleBundle>(key, (prev) => {
      if (!prev) return prev;
      const without = prev.hosted.filter((h) => h.id !== id);
      if (!item || item.status !== "booked" || new Date(item.startsAt).getTime() < Date.now()) return { ...prev, hosted: without };
      const hosted: HostedBooking = {
        id: item.id,
        startsAt: item.startsAt,
        durationMin: item.durationMin,
        mode: item.mode,
        room: item.room,
        linkSource: item.linkSource,
        groupName: item.groupName,
        requesterName: "Student",
      };
      return { ...prev, hosted: [...without, hosted].sort((a, b) => a.startsAt.localeCompare(b.startsAt)) };
    });
  };

  const handlers: RealtimeHandler[] = [
    {
      table: "availability_blocks",
      filter: `owner_id=eq.${profileId}`,
      onRow: (p) => {
        qc.setQueryData<ScheduleBundle>(key, (prev) => {
          if (!prev) return prev;
          if (p.eventType === "DELETE") {
            const id = (p.old as { id?: string }).id;
            return { ...prev, availability: prev.availability.filter((a) => a.id !== id) };
          }
          return { ...prev, availability: sortAvail(upsertById(prev.availability, toAvail(p.new))) };
        });
      },
    },
    { table: "consultations", filter: `host_id=eq.${profileId}`, onRow: applyHosted },
  ];

  useRealtimeHandlers(`schedule:${profileId}`, handlers);
}
