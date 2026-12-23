"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  markChannelRead,
  useChannelQuery,
  useChannelsQuery,
  useMessagesQuery,
  usePaperQuery,
  type ChannelSummary,
} from "@/lib/query/channels";
import { useChannelRealtime, usePaperRealtime } from "@/lib/realtime/workspace-realtime";
import { LuPrinter as Printer } from "react-icons/lu";
import { PinnedPaper } from "@/components/channel/pinned-paper";
import { MessageThread } from "@/components/channel/message-thread";
import { DefenseDossier } from "@/components/channel/defense-dossier";
import { InviteLinksPanel } from "@/components/channel/invite-links-panel";
import { ChannelLoading } from "@/components/ui/skeletons";
import { ROLE_LABEL } from "@/lib/types";
import { useWorkspace, type WorkspaceUser } from "@/components/workspace/workspace-context";

export function ChannelView({ channelId, user }: { channelId: string; user: WorkspaceUser }) {
  const { navigate } = useWorkspace();
  const qc = useQueryClient();
  const channelQ = useChannelQuery(channelId);
  const paperQ = usePaperQuery(channelId);
  const messagesQ = useMessagesQuery(channelId);
  const channelsQ = useChannelsQuery();

  useChannelRealtime(channelId);
  const latestId = paperQ.data?.versions[0]?.id ?? null;
  usePaperRealtime(channelId, paperQ.data?.paperId ?? null, latestId);

  // Capture the last-read cutoff once per channel open so the "New messages" divider
  // stays visible for this viewing session even after mark_channel_read clears unread.
  const [marker, setMarker] = useState<{ channelId: string; since: string | null; show: boolean } | null>(null);
  if (marker?.channelId !== channelId && channelsQ.data) {
    const summary = channelsQ.data.find((c: ChannelSummary) => c.id === channelId);
    setMarker({
      channelId,
      since: summary?.lastReadAt ?? null,
      show: (summary?.unreadCount ?? 0) > 0,
    });
  }

  // Mark the channel read when opened/focused or when a new message arrives while visible.
  const lastMessageKey = messagesQ.data?.at(-1)?.id ?? "empty";
  const markedKeyRef = useRef<string | null>(null);
  const markRead = useCallback(() => {
    if (!channelQ.data || messagesQ.isPending || !messagesQ.data) return;
    if (typeof document !== "undefined" && document.hidden) return;
    const key = `${channelId}:${lastMessageKey}`;
    if (markedKeyRef.current === key) return;
    markedKeyRef.current = key;
    void markChannelRead(qc, channelId).then((readAt) => {
      if (!readAt) markedKeyRef.current = null;
    });
  }, [channelId, channelQ.data, lastMessageKey, messagesQ.data, messagesQ.isPending, qc]);

  useEffect(() => {
    markRead();
  }, [markRead]);

  useEffect(() => {
    const onVisible = () => markRead();
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [markRead]);

  if (channelQ.isPending) return <ChannelLoading />;
  if (channelQ.isError) {
    return (
      <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-4 text-sm text-danger">
        Could not load this channel. Check your connection and try again.
      </p>
    );
  }
  if (!channelQ.data) {
    return (
      <div className="grid place-items-center gap-2 rounded-xl border border-dashed border-border p-10 text-center">
        <p className="font-serif text-lg font-medium">Channel not found</p>
        <p className="text-sm text-muted">It may have been removed, or you no longer have access.</p>
        <button type="button" onClick={() => navigate("/groups")} className="mt-2 text-sm font-medium text-accent underline underline-offset-2">
          Back to channels
        </button>
      </div>
    );
  }

  const { group, members, consultants } = channelQ.data;
  const staff = group.adviser_id === user.id || group.co_adviser_id === user.id;
  const myMembership = members.find((m) => m.id === user.id);
  const isLeader = myMembership?.subRole === "leader";
  const isMember = !!myMembership;
  const isConsultant = user.role === "consultant" && !staff && !isMember;
  const paper = paperQ.data;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem] print:block">
      <section className="min-w-0 grid gap-4 print:block">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between print:block">
          <div className="min-w-0">
            <p className="text-sm text-muted">Thesis group</p>
            <h1 className="mt-1 text-xl sm:text-2xl font-medium tracking-tight break-words">{group.name}</h1>
            <p className="mt-1 text-sm text-muted line-clamp-2 print:line-clamp-none">{group.thesis_title || "Thesis title not set yet"}</p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-11 sm:h-10 w-fit shrink-0 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium hover:bg-surface-2 transition-colors print:hidden"
          >
            <Printer className="size-4" /> Export summary
          </button>
        </header>

        <DefenseDossier group={group} members={members} consultants={consultants} paper={paper} />

        <div className="print:hidden">
          {paperQ.isPending ? (
            <div className="skeleton h-28 w-full rounded-xl" aria-hidden="true" />
          ) : (
            <PinnedPaper
              groupId={group.id}
              paperId={paper?.paperId ?? null}
              versions={paper?.versions ?? []}
              receipts={paper?.receipts ?? []}
              viewerId={user.id}
              viewerName={user.fullName}
              viewerIsStaff={staff}
              viewerCanPublish={isMember}
              viewerIsConsultant={isConsultant}
            />
          )}
        </div>

        <div className="print:hidden">
          <MessageThread
            groupId={group.id}
            viewerId={user.id}
            viewerName={user.fullName}
            messages={messagesQ.data ?? []}
            isPending={messagesQ.isPending}
            unreadSince={marker?.channelId === channelId ? marker.since : null}
            showUnreadDivider={!!marker && marker.channelId === channelId && marker.show}
          />
        </div>
      </section>

      <aside className="grid gap-4 content-start print:hidden">
        <div className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-medium">
            Members <span className="font-normal tabular-nums text-muted">{members.length}</span>
          </h2>
          <ul className="mt-3 grid gap-2">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">
                  {m.name}
                  {m.id === user.id && <span className="text-muted"> (you)</span>}
                </span>
                <span className="shrink-0 text-xs text-muted">
                  {m.subRole === "leader" ? "Leader" : m.role === "advisee" ? "Member" : ROLE_LABEL[m.role]}
                </span>
              </li>
            ))}
            {group.pending_member_names.map((n) => (
              <li key={n} className="flex items-center justify-between gap-2 text-sm text-muted">
                <span className="truncate">{n}</span>
                <span className="shrink-0 text-xs">Not joined</span>
              </li>
            ))}
          </ul>
          {consultants.length > 0 && (
            <p className="mt-4 border-t border-border pt-3 text-xs text-muted">Consultant: {consultants.join(", ")}</p>
          )}
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 grid gap-2">
          <h2 className="text-sm font-medium">Quick actions</h2>
          <button
            type="button"
            onClick={() => navigate("/bookings")}
            className="flex items-center rounded-lg px-2 py-2 text-left text-sm text-accent hover:bg-surface-2 transition-colors"
          >
            Book a consultation
          </button>
          {staff && (
            <p className="rounded-lg bg-surface-2 px-2 py-1.5 text-xs">
              Consultant code: <span className="font-mono font-medium select-all">{group.share_slug}</span>
            </p>
          )}
          {(staff || isLeader) && <InviteLinksPanel groupId={group.id} userId={user.id} leaderOnly={!staff} />}
        </div>
      </aside>
    </div>
  );
}
