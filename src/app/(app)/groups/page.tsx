import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/supabase/server";
import { GroupsLive } from "@/components/groups/groups-live";

export const metadata = { title: "Channels" };

export default async function GroupsPage() {
  await connection();
  const me = await getCurrentUser();
  if (!me) notFound();

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Channels</h1>
        <p className="text-sm text-muted">Thesis groups you can access.</p>
      </header>
      <GroupsLive />
    </div>
  );
}
