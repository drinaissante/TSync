import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { RequestInbox, type InboxRequest } from "@/components/requests/request-inbox";
import { ListPageSkeleton } from "@/components/ui/skeletons";

export const metadata = { title: "Requests" };

export default async function RequestsPage() {
  await connection();
  const me = await getCurrentUser();
  if (!me) notFound();
  const isFaculty = me.role === "adviser" || me.role === "co_adviser";

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Requests</h1>
        <p className="text-sm text-muted">
          {isFaculty ? "Requests sent to you by students and consultants." : "Requests you have sent to advisers."}
        </p>
      </header>
      <Suspense fallback={<ListPageSkeleton rows={3} />}>
        <InboxLoader profileId={me.id} isFaculty={isFaculty} />
      </Suspense>
    </div>
  );
}

async function InboxLoader({ profileId, isFaculty }: { profileId: string; isFaculty: boolean }) {
  const supabase = await createClient();
  const query = supabase
    .from("access_requests")
    .select("id, kind, requester_name, requester_email, group_name, thesis_title, abstract, member_names, status, decision_note, group_id, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  const { data } = isFaculty
    ? await query.eq("target_profile_id", profileId)
    : await query.eq("requester_profile_id", profileId);

  const requests: InboxRequest[] = (data ?? []).map((r) => ({
    id: r.id,
    kind: r.kind as InboxRequest["kind"],
    requesterName: r.requester_name,
    requesterEmail: r.requester_email,
    groupName: r.group_name,
    thesisTitle: r.thesis_title,
    abstract: r.abstract,
    members: r.member_names ?? [],
    status: r.status as InboxRequest["status"],
    decisionNote: r.decision_note,
    groupId: r.group_id,
    createdAt: r.created_at,
  }));

  return <RequestInbox requests={requests} isFaculty={isFaculty} />;
}
