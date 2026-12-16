import { notFound } from "next/navigation";
import { connection } from "next/server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { BookingPanel } from "@/components/bookings/booking-panel";
import { MyConsultations } from "@/components/bookings/my-consultations";
import type { GroupOption } from "@/lib/booking/types";

export const metadata = { title: "Bookings" };

export default async function BookingsPage() {
  await connection();
  const me = await getCurrentUser();
  if (!me) notFound();
  const supabase = await createClient();

  const { data: groupRows } = await supabase.from("groups").select("id, name").order("name");
  const groups: GroupOption[] = (groupRows ?? []).map((g) => ({ id: g.id, name: g.name }));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <section className="grid gap-4 min-w-0">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Book a consultation</h1>
          <p className="text-sm text-muted">Times are shown in your timezone. Hosts from your team appear first.</p>
        </header>
        {groups.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
            You need access to a thesis group before booking.
          </p>
        ) : (
          <BookingPanel groups={groups} />
        )}
      </section>
      <aside className="min-w-0">
        <h2 className="mb-3 text-sm font-semibold">Your consultations</h2>
        <MyConsultations profileId={me.id} />
      </aside>
    </div>
  );
}
