import { notFound } from "next/navigation";
import { LuUsers as Users, LuCalendarPlus as CalendarPlus } from "react-icons/lu";
import Link from "next/link";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { PinnedPaper, type PaperVersion, type ViewReceipt } from "@/components/channel/pinned-paper";
import { MessageThread, type ChannelMessage } from "@/components/channel/message-thread";
import { InviteLinksPanel } from "@/components/channel/invite-links-panel";
import { ROLE_LABEL, type Role, type SubRole } from "@/lib/types";

export const metadata = { title: "Channel" };

type Params = { params: Promise<{ id: string }> };

export default async function GroupChannelPage({ params }: Params) {
  const { id } = await params;
  const me = await getCurrentUser();
  if (!me) notFound();
  const supabase = await createClient();

  const [groupRes, membersRes, paperRes, consultantsRes, messagesRes] = await Promise.all([
    supabase.from("groups").select("id, name, thesis_title, adviser_id, co_adviser_id, pending_member_names, share_slug").eq("id", id).maybeSingle(),
    supabase.from("group_members").select("sub_role, profiles(id, full_name, role)").eq("group_id", id),
    supabase.from("papers").select("id, title").eq("group_id", id).maybeSingle(),
    supabase.from("group_consultants").select("status, requested_by, profiles(id, full_name)").eq("group_id", id),
    supabase.from("messages").select("id, body, created_at, author_id, profiles(full_name)").eq("group_id", id).order("created_at", { ascending: false }).limit(50),
  ]);

  const group = groupRes.data;
  if (!group) notFound();

  const staff = group.adviser_id === me.id || group.co_adviser_id === me.id;
  const myMembership = (membersRes.data ?? []).find((m) => (m.profiles as unknown as { id: string })?.id === me.id);
  const isLeader = myMembership?.sub_role === "leader";

  let versions: PaperVersion[] = [];
  let receipts: ViewReceipt[] = [];
  if (paperRes.data) {
    const { data: vs } = await supabase
      .from("paper_versions")
      .select("id, version_no, storage_path, external_url, notes, created_at, submitted_at, profiles!paper_versions_uploaded_by_fkey(full_name)")
      .eq("paper_id", paperRes.data.id)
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

  const members = (membersRes.data ?? []).map((m) => {
    const p = m.profiles as unknown as { id: string; full_name: string; role: Role };
    return { id: p.id, name: p.full_name, role: p.role, subRole: m.sub_role as SubRole };
  });
  const consultants = (consultantsRes.data ?? [])
    .filter((c) => c.status === "accepted")
    .map((c) => (c.profiles as unknown as { full_name: string }).full_name);

  const initialMessages: ChannelMessage[] = (messagesRes.data ?? [])
    .map((m) => ({
      id: m.id,
      body: m.body,
      createdAt: m.created_at,
      authorId: m.author_id,
      authorName: (m.profiles as unknown as { full_name: string } | null)?.full_name ?? "Member",
    }))
    .reverse();

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <section className="min-w-0 grid gap-4">
        <header>
          <p className="text-xs uppercase tracking-wide text-muted">Channel</p>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight truncate">{group.name}</h1>
          <p className="text-sm text-muted line-clamp-2">{group.thesis_title || "Thesis title not set yet"}</p>
        </header>

        <PinnedPaper
          groupId={group.id}
          paperId={paperRes.data?.id ?? null}
          versions={versions}
          receipts={receipts}
          viewerIsStaff={staff}
          viewerCanPublish={!!myMembership}
          viewerIsConsultant={!staff && !myMembership && consultants.length > 0}
          viewerId={me.id}
        />

        <MessageThread groupId={group.id} viewerId={me.id} initialMessages={initialMessages} />
      </section>

      <aside className="grid gap-4 content-start">
        <div className="rounded-xl border border-border bg-surface p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><Users className="size-4" /> Members ({members.length})</h2>
          <ul className="mt-3 grid gap-2">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{m.name}{m.id === me.id && <span className="text-muted"> (you)</span>}</span>
                <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">
                  {m.subRole === "leader" ? "Leader" : m.role === "advisee" ? "Member" : ROLE_LABEL[m.role]}
                </span>
              </li>
            ))}
            {((group.pending_member_names ?? []) as string[]).map((n) => (
              <li key={n} className="flex items-center justify-between gap-2 text-sm text-muted">
                <span className="truncate">{n}</span>
                <span className="rounded-full border border-dashed border-border px-2 py-0.5 text-[11px]">Not joined</span>
              </li>
            ))}
          </ul>
          {consultants.length > 0 && (
            <p className="mt-4 text-xs text-muted">Consultant: {consultants.join(", ")}</p>
          )}
        </div>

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
          {(staff || isLeader) && <InviteLinksPanel groupId={group.id} leaderOnly={!staff} />}
        </div>
      </aside>
    </div>
  );
}
