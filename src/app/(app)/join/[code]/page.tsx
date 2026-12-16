import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/supabase/server";
import { loadConsultation } from "@/lib/booking/load";
import { ConsultationDetail } from "@/components/bookings/consultation-detail";
import { DetailLoading } from "@/components/ui/skeletons";

export const metadata = { title: "Join" };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  await connection();
  const { code } = await params;
  const me = await getCurrentUser();
  if (!me) notFound();
  if (!/^[a-f0-9]{18}$/.test(code)) notFound();

  return (
    <Suspense fallback={<DetailLoading />}>
      <JoinLoader code={code} viewerId={me.id} />
    </Suspense>
  );
}

async function JoinLoader({ code, viewerId }: { code: string; viewerId: string }) {
  const loaded = await loadConsultation({ joinCode: code });
  if (!loaded || loaded.item.linkSource !== "internal") notFound();
  return <ConsultationDetail item={loaded.item} viewerId={viewerId} initialNotes={loaded.initialNotes} isInternalPage />;
}
