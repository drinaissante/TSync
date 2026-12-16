import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/supabase/server";
import { BookingsLoader } from "@/components/bookings/bookings-loader";
import { MyConsultations } from "@/components/bookings/my-consultations";

export const metadata = { title: "Bookings" };

export default async function BookingsPage() {
  await connection();
  const me = await getCurrentUser();
  if (!me) notFound();

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <section className="grid gap-4 min-w-0">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Book a consultation</h1>
          <p className="text-sm text-muted">Times are shown in your timezone. Hosts from your team appear first.</p>
        </header>
        <BookingsLoader />
      </section>
      <aside className="min-w-0">
        <h2 className="mb-3 text-sm font-semibold">Your consultations</h2>
        <MyConsultations profileId={me.id} />
      </aside>
    </div>
  );
}
