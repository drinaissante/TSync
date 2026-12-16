import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { AcceptingToggle } from "@/components/dashboard/accepting-toggle";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  await connection();
  const me = await getCurrentUser();
  if (!me || (me.role !== "adviser" && me.role !== "co_adviser")) notFound();

  return (
    <DashboardView
      profileId={me.id}
      name={me.fullName}
      toggle={
        <Suspense fallback={<div className="skeleton h-10 w-48 rounded-full" aria-hidden="true" />}>
          <AcceptingToggleLoader userId={me.id} />
        </Suspense>
      }
    />
  );
}

async function AcceptingToggleLoader({ userId }: { userId: string }) {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("accepting_requests").eq("id", userId).single();
  return <AcceptingToggle userId={userId} initial={data?.accepting_requests ?? true} />;
}
