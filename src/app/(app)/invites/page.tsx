import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/supabase/server";
import { InvitesLive } from "@/components/invites/invites-live";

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
      <InvitesLive profileId={me.id} />
    </div>
  );
}
