import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/supabase/server";
import { loadConsultation } from "@/lib/booking/load";
import { ConsultationDetail } from "@/components/bookings/consultation-detail";

export const metadata = { title: "Join" };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  await connection();
  const { code } = await params;
  const me = await getCurrentUser();
  if (!me) notFound();
  if (!/^[a-f0-9]{18}$/.test(code)) notFound();

  const loaded = await loadConsultation({ joinCode: code });
  if (!loaded || loaded.item.linkSource !== "internal") notFound();

  return (
    <ConsultationDetail item={loaded.item} viewerId={me.id} initialNotes={loaded.initialNotes} isInternalPage />
  );
}
