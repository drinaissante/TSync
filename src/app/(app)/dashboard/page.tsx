import { notFound } from "next/navigation";
import { connection } from "next/server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  await connection();
  const me = await getCurrentUser();
  if (!me || (me.role !== "adviser" && me.role !== "co_adviser")) notFound();

  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("accepting_requests").eq("id", me.id).single();

  return <DashboardView name={me.fullName} accepting={data?.accepting_requests ?? true} />;
}
