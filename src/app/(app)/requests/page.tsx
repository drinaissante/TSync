import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/supabase/server";
import { RequestsLive } from "@/components/requests/requests-live";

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
      <RequestsLive profileId={me.id} isFaculty={isFaculty} />
    </div>
  );
}
