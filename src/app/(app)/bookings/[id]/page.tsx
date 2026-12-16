import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/supabase/server";
import { loadConsultation } from "@/lib/booking/load";
import { ConsultationDetail } from "@/components/bookings/consultation-detail";
import { DetailLoading } from "@/components/ui/skeletons";

export const metadata = { title: "Consultation" };

export default async function ConsultationPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const me = await getCurrentUser();
  if (!me) notFound();

  return (
    <Suspense fallback={<DetailLoading />}>
      <DetailLoader id={id} viewerId={me.id} />
    </Suspense>
  );
}

async function DetailLoader({ id, viewerId }: { id: string; viewerId: string }) {
  const loaded = await loadConsultation({ id });
  if (!loaded) notFound();
  return <ConsultationDetail item={loaded.item} viewerId={viewerId} initialNotes={loaded.initialNotes} />;
}
