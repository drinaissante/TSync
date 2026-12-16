import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LuUsers as Users, LuCalendarPlus as CalendarPlus } from "react-icons/lu";
import Link from "next/link";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { PinnedPaper, type PaperVersion, type ViewReceipt } from "@/components/channel/pinned-paper";
import { MessageThread, type ChannelMessage } from "@/components/channel/message-thread";
import { InviteLinksPanel } from "@/components/channel/invite-links-panel";
import { ChannelRealtime } from "@/components/channel/channel-realtime";
import { ROLE_LABEL, type Role, type SubRole } from "@/lib/types";

export const metadata = { title: "Channel" };

type Params = { params: Promise<{ id: string }> };

export default async function GroupChannelPage({ params }: Params) {
  await connection();
  const { id } = await params;
  const me = await getCurrentUser();
  if (!me) notFound();
  const supabase = await createClient();

  // Only the group row and my membership are awaited here, so the header and quick actions render at once.
  const [groupRes, membershipRes] = await Promise.all([
    supabase.from("groups").select("id, name, thesis_title, adviser_id, co_adviser_id, share_slug").eq("id", id).maybeSingle(),
    supabase.from("group_members").select("sub_role").eq("group_id", id).eq("profile_id", me.id).maybeSingle(),
  ]);

  const group = groupRes.data;
  if (!group) notFound();

  const staff = group.adviser_id === me.id || group.co_adviser_id === me.id;
  const isMember = !!membershipRes.data;
  const isLeader = membershipRes.data?.sub_role === "leader";
  const isConsultant = me.role === "consultant" && !staff && !isMember;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <ChannelRealtime groupId={group.id} />
      <section className="min-w-0 grid gap-4">
        <header>
          <p className="text-xs uppercase tracking-wide text-muted">Channel</p>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight truncate">{group.name}</h1>
          <p className="text-sm text-muted line-clamp-2">{group.thesis_title || "Thesis title not set yet"}</p>
        </header>

        <Suspense fallback={<div className="skeleton h-28 w-full rounded-xl" aria-hidden="true" />}>
          <PinnedPaperLoader
            groupId={group.id}
            viewerId={me.id}
            viewerIsStaff={staff}
            viewerCanPublish={isMember}
            viewerIsConsultant={isConsultant}
          />
        </Suspense>

        <Suspense fallback={<div className="skeleton h-96 w-full rounded-xl" aria-hidden="true" />}>
          <MessageThreadLoader groupId={group.id} viewerId={me.id} />
        </Suspense>
      </section>

      <aside className="grid gap-4 content-start">
        <Suspense fallback={<div className="skeleton h-56 w-full rounded-xl" aria-hidden="true" />}>
          <MembersCard groupId={group.id} viewerId={me.id} />
        </Suspense>

        <div className="rounded-xl border border-border bg-surface p-4 grid gap-2">
          <h2 className="text-sm font-semibold">Quick actions</h2>
          <Link href="/bookings" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface-2">
            <CalendarPlus className="size-4" /> Book a consultation
          </Link>
          {staff && (
            <p className="rounded-lg bg-surface-2 p-2 text-xs">
              Consultant code: <span className="font-mono font-semibold select-all">{group.share_slug}</span>
            </p>
          )}
          {(staff || isLeader) && <InviteLinksPanel groupId={group.id} userId={me.id} leaderOnly={!staff} />}
        </div>
      </aside>
    </div>
  );
}

async function PinnedPaperLoader({
  groupId,
  viewerId,
  viewerIsStaff,
  viewerCanPublish,
  viewerIsConsultant,
}: {
  groupId: string;
  viewerId: string;
  viewerIsStaff: boolean;
  viewerCanPublish: boolean;
  viewerIsConsultant: boolean;
}) {
  const supabase = await createClient();
  const { data: paper } = await supabase.from("papers").select("id").eq("group_id", groupId).maybeSingle();

  let versions: PaperVersion[] = [];
  let receipts: ViewReceipt[] = [];
  if (paper) {
    const { data: vs } = await supabase
      .from("paper_versions")
      .select("id, version_no, storage_path, external_url, notes, created_at, submitted_at, profiles!paper_versions_uploaded_by_fkey(full_name)")
      .eq("paper_id", paper.id)
      .order("version_no", { ascending: false })
      .limit(20);
    versions = (vs ?? []).map((v) => ({
      id: v.id,
      versionNo: v.version_no,
      kind: v.storage_path ? "file" : "link",
      storagePath: v.storage_path,
      externalUrl: v.external_url,
      notes: v.notes,
      createdAt: v.created_at,
      submittedAt: v.submitted_at,
      uploadedBy: (v.profiles as unknown as { full_name: string } | null)?.full_name ?? "Unknown",
    }));

    if (versions[0]) {
      const { data: views } = await supabase
        .from("paper_views")
        .select("viewed_at, profiles(full_name)")
        .eq("version_id", versions[0].id)
        .order("viewed_at", { ascending: false });
      receipts = (views ?? []).map((w) => ({
        viewerName: (w.profiles as unknown as { full_name: string } | null)?.full_name ?? "Staff",
        viewedAt: w.viewed_at,
      }));
    }
  }

  return (
    <PinnedPaper
      groupId={groupId}
      paperId={paper?.id ?? null}
      versions={versions}
      receipts={receipts}
      viewerIsStaff={viewerIsStaff}
      viewerCanPublish={viewerCanPublish}
      viewerIsConsultant={viewerIsConsultant}
      viewerId={viewerId}
    />
  );
}

async function MessageThreadLoader({ groupId, viewerId }: { groupId: string; viewerId: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("messages")
    .select("id, body, created_at, author_id, profiles(full_name)")
    .eq("group_id", groupId)
    .order("created_at", { ascending: false })
    .limit(50);

  const initialMessages: ChannelMessage[] = (data ?? [])
    .map((m) => ({
      id: m.id,
      body: m.body,
      createdAt: m.created_at,
      authorId: m.author_id,
      authorName: (m.profiles as unknown as { full_name: string } | null)?.full_name ?? "Member",
    }))
    .reverse();

  return <MessageThread groupId={groupId} viewerId={viewerId} initialMessages={initialMessages} />;
}

async function MembersCard({ groupId, viewerId }: { groupId: string; viewerId: string }) {
  const supabase = await createClient();
  const [membersRes, consultantsRes, pendingRes] = await Promise.all([
    supabase.from("group_members").select("sub_role, profiles(id, full_name, role)").eq("group_id", groupId),
    supabase.from("group_consultants").select("status, profiles(full_name)").eq("group_id", groupId),
    supabase.from("groups").select("pending_member_names").eq("id", groupId).maybeSingle(),
  ]);

  const members = (membersRes.data ?? []).map((m) => {
    const p = m.profiles as unknown as { id: string; full_name: string; role: Role };
    return { id: p.id, name: p.full_name, role: p.role, subRole: m.sub_role as SubRole };
  });
  const consultants = (consultantsRes.data ?? [])
    .filter((c) => c.status === "accepted")
    .map((c) => (c.profiles as unknown as { full_name: string }).full_name);
  const pending = ((pendingRes.data?.pending_member_names ?? []) as string[]);

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Users className="size-4" /> Members ({members.length})</h2>
      <ul className="mt-3 grid gap-2">
        {members.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate">{m.name}{m.id === viewerId && <span className="text-muted"> (you)</span>}</span>
            <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">
              {m.subRole === "leader" ? "Leader" : m.role === "advisee" ? "Member" : ROLE_LABEL[m.role]}
            </span>
          </li>
        ))}
        {pending.map((n) => (
          <li key={n} className="flex items-center justify-between gap-2 text-sm text-muted">
            <span className="truncate">{n}</span>
            <span className="rounded-full border border-dashed border-border px-2 py-0.5 text-[11px]">Not joined</span>
          </li>
        ))}
      </ul>
      {consultants.length > 0 && <p className="mt-4 text-xs text-muted">Consultant: {consultants.join(", ")}</p>}
    </div>
  );
}
