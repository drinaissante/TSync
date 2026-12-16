import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { InvitesList, type InviteRow } from "@/components/invites/invites-list";
import { ListPageSkeleton } from "@/components/ui/skeletons";

export const metadata = { title: "Invite links" };

export default async function InvitesPage() {
  await connection();
  const me = await getCurrentUser();
  if (!me || (me.role !== "adviser" && me.role !== "co_adviser")) notFound();

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Invite links</h1>
        <p className="text-sm text-muted">
          Links you created for your groups. Each expires after 7 days or when it reaches its use limit.
        </p>
      </header>
      <Suspense fallback={<ListPageSkeleton rows={3} />}>
        <InvitesLoader profileId={me.id} />
      </Suspense>
    </div>
  );
}

async function InvitesLoader({ profileId }: { profileId: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("invite_links")
    .select("id, target_role, target_sub_role, max_uses, use_count, expires_at, revoked_at, created_at, groups(name)")
    .eq("created_by", profileId)
    .order("created_at", { ascending: false })
    .limit(100);

  const invites: InviteRow[] = (data ?? []).map((i) => ({
    id: i.id,
    targetRole: i.target_role,
    targetSubRole: i.target_sub_role,
    maxUses: i.max_uses,
    useCount: i.use_count,
    expiresAt: i.expires_at,
    revokedAt: i.revoked_at,
    createdAt: i.created_at,
    groupName: (i.groups as unknown as { name: string } | null)?.name ?? "Group",
  }));

  return <InvitesList invites={invites} />;
}
