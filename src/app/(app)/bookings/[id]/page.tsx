import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/supabase/server";
import { loadConsultation } from "@/lib/booking/load";
import { ConsultationDetail } from "@/components/bookings/consultation-detail";

export const metadata = { title: "Consultation" };

export default async function ConsultationPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const me = await getCurrentUser();
  if (!me) notFound();
  const loaded = await loadConsultation({ id });
  if (!loaded) notFound();

  return <ConsultationDetail item={loaded.item} viewerId={me.id} initialNotes={loaded.initialNotes} />;
}
