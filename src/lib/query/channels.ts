"use client";

import { useQuery, type QueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { queryKeys } from "@/lib/query/keys";
import type { Role, SubRole } from "@/lib/types";
import type { PaperVersion, ViewReceipt } from "@/components/channel/pinned-paper";
import type { ChannelMessage } from "@/components/channel/message-thread";

export type ChannelSummary = {
  id: string;
  name: string;
  thesis_title: string;
  unreadCount: number;
  lastReadAt: string | null;
  lastMessageAt: string | null;
};

type UnreadSummaryRow = {
  group_id: string;
  last_read_at: string | null;
  last_message_at: string | null;
  unread_count: number | string;
};

export async function fetchChannels(): Promise<ChannelSummary[]> {
  const supabase = createClient();
  const [groupsRes, summaryRes] = await Promise.all([
    supabase.from("groups").select("id, name, thesis_title").order("created_at", { ascending: false }),
    supabase.rpc("channel_unread_summary"),
  ]);
  if (groupsRes.error) throw groupsRes.error;
  if (summaryRes.error) throw summaryRes.error;

  const summary = new Map<string, UnreadSummaryRow>();
  for (const row of (summaryRes.data ?? []) as UnreadSummaryRow[]) summary.set(row.group_id, row);

  return (groupsRes.data ?? []).map((g: { id: string; name: string; thesis_title: string }) => {
    const s = summary.get(g.id);
    return {
      id: g.id,
      name: g.name,
      thesis_title: g.thesis_title,
      unreadCount: Number(s?.unread_count ?? 0),
      lastReadAt: s?.last_read_at ?? null,
      lastMessageAt: s?.last_message_at ?? null,
    };
  });
}

/** Marks a channel read up to the database clock and patches the cached channel summary. */
export async function markChannelRead(qc: QueryClient, channelId: string): Promise<string | null> {
  const { data, error } = await createClient().rpc("mark_channel_read", { p_group_id: channelId });
  if (error) return null;
  const lastReadAt = typeof data === "string" ? data : null;
  if (!lastReadAt) return null;

  qc.setQueryData<ChannelSummary[]>(queryKeys.channels, (old = []) =>
    old.map((c) => {
      if (c.id !== channelId) return c;
      const nextRead = c.lastReadAt && c.lastReadAt > lastReadAt ? c.lastReadAt : lastReadAt;
      return { ...c, lastReadAt: nextRead, unreadCount: 0 };
    }),
  );
  return lastReadAt;
}

export type ChannelRow = {
  id: string;
  name: string;
  thesis_title: string;
  adviser_id: string;
  co_adviser_id: string | null;
  share_slug: string;
  pending_member_names: string[];
};

export type ChannelMember = { id: string; name: string; role: Role; subRole: SubRole };

export type ChannelBundle = {
  group: ChannelRow;
  members: ChannelMember[];
  consultants: string[];
};

export async function fetchChannel(channelId: string): Promise<ChannelBundle | null> {
  const supabase = createClient();
  const [groupRes, membersRes, consultantsRes] = await Promise.all([
    supabase
      .from("groups")
      .select("id, name, thesis_title, adviser_id, co_adviser_id, share_slug, pending_member_names")
      .eq("id", channelId)
      .maybeSingle(),
    supabase
      .from("group_members")
      .select("profile_id, sub_role, profiles(id, full_name, role)")
      .eq("group_id", channelId),
    supabase
      .from("group_consultants")
      .select("consultant_id, status, profiles(full_name)")
      .eq("group_id", channelId),
  ]);
  if (groupRes.error) throw groupRes.error;
  if (!groupRes.data) return null;
  if (membersRes.error) throw membersRes.error;
  if (consultantsRes.error) throw consultantsRes.error;

  const members: ChannelMember[] = (membersRes.data ?? []).map(
    (m: { profile_id?: string; sub_role: string; profiles: unknown }) => {
      const p = m.profiles as { id?: string; full_name?: string; role?: Role } | null;
      return {
        id: p?.id ?? m.profile_id ?? "",
        name: p?.full_name ?? "Member",
        role: p?.role ?? "advisee",
        subRole: m.sub_role as SubRole,
      };
    },
  );
  const consultants = (consultantsRes.data ?? [])
    .filter((c: { status: string; profiles: unknown }) => c.status === "accepted")
    .map((c: { status: string; profiles: unknown }) => {
      const p = c.profiles as { full_name?: string } | null;
      return p?.full_name ?? "Consultant";
    });

  return {
    group: {
      ...groupRes.data,
      pending_member_names: (groupRes.data.pending_member_names ?? []) as string[],
    } as ChannelRow,
    members,
    consultants,
  };
}

export type PaperBundle = {
  paperId: string | null;
  versions: PaperVersion[];
  receipts: ViewReceipt[];
};

export async function fetchPaper(channelId: string): Promise<PaperBundle> {
  const supabase = createClient();
  const { data: paper, error } = await supabase.from("papers").select("id").eq("group_id", channelId).maybeSingle();
  if (error) throw error;
  if (!paper) return { paperId: null, versions: [], receipts: [] };

  const { data: vs, error: vErr } = await supabase
    .from("paper_versions")
    .select("id, version_no, storage_path, external_url, notes, change_summary, created_at, submitted_at, profiles!paper_versions_uploaded_by_fkey(full_name)")
    .eq("paper_id", paper.id)
    .order("version_no", { ascending: false })
    .limit(20);
  if (vErr) throw vErr;

  const versions: PaperVersion[] = (vs ?? []).map(
    (v: {
      id: string; version_no: number; storage_path: string | null; external_url: string | null;
      notes: string; change_summary: string | null; created_at: string; submitted_at: string | null; profiles: unknown;
    }) => ({
      id: v.id,
      versionNo: v.version_no,
      kind: v.storage_path ? "file" : "link",
      storagePath: v.storage_path,
      externalUrl: v.external_url,
      notes: v.notes,
      changeSummary: v.change_summary ?? null,
      createdAt: v.created_at,
      submittedAt: v.submitted_at,
      uploadedBy: (v.profiles as unknown as { full_name: string } | null)?.full_name ?? "Unknown",
    }),
  );

  let receipts: ViewReceipt[] = [];
  if (versions[0]) {
    const { data: views, error: wErr } = await supabase
      .from("paper_views")
      .select("viewer_id, viewed_at, profiles(full_name)")
      .eq("version_id", versions[0].id)
      .order("viewed_at", { ascending: false });
    if (wErr) throw wErr;
    receipts = (views ?? []).map((w: { viewer_id: string; viewed_at: string; profiles: unknown }) => ({
      viewerId: w.viewer_id,
      viewerName: (w.profiles as unknown as { full_name: string } | null)?.full_name ?? "Staff",
      viewedAt: w.viewed_at,
    }));
  }
  return { paperId: paper.id, versions, receipts };
}

export async function fetchMessages(channelId: string): Promise<ChannelMessage[]> {
  const { data, error } = await createClient()
    .from("messages")
    .select("id, body, created_at, author_id, profiles(full_name)")
    .eq("group_id", channelId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? [])
    .map((m: { id: string; body: string; created_at: string; author_id: string; profiles: unknown }) => ({
      id: m.id,
      body: m.body,
      createdAt: m.created_at,
      authorId: m.author_id,
      authorName: (m.profiles as unknown as { full_name: string } | null)?.full_name ?? "Member",
    }))
    .reverse();
}

export function useChannelsQuery() {
  return useQuery({
    queryKey: queryKeys.channels,
    staleTime: 60_000,
    queryFn: fetchChannels,
  });
}

export function useChannelQuery(channelId: string) {
  return useQuery({
    queryKey: queryKeys.channel(channelId),
    staleTime: 5 * 60_000,
    queryFn: () => fetchChannel(channelId),
  });
}

export function usePaperQuery(channelId: string) {
  return useQuery({
    queryKey: queryKeys.paper(channelId),
    staleTime: 5 * 60_000,
    queryFn: () => fetchPaper(channelId),
  });
}

export function useMessagesQuery(channelId: string) {
  return useQuery({
    queryKey: queryKeys.messages(channelId),
    staleTime: 5 * 60_000,
    queryFn: () => fetchMessages(channelId),
  });
}

/** Warm the channel, paper and message caches on hover/focus so the first click paints instantly. */
export function prefetchChannel(qc: QueryClient, channelId: string) {
  void qc.prefetchQuery({ queryKey: queryKeys.channel(channelId), staleTime: 5 * 60_000, queryFn: () => fetchChannel(channelId) });
  void qc.prefetchQuery({ queryKey: queryKeys.paper(channelId), staleTime: 5 * 60_000, queryFn: () => fetchPaper(channelId) });
  void qc.prefetchQuery({ queryKey: queryKeys.messages(channelId), staleTime: 5 * 60_000, queryFn: () => fetchMessages(channelId) });
}
