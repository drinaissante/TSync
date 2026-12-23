import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { RequestForm, type FacultyOption } from "@/components/request/request-form";
import { FormLoading } from "@/components/ui/skeletons";

export const metadata = { title: "Request a faculty adviser" };

export default function RequestPage() {
  return (
    <div className="min-h-dvh px-1.5 py-10 sm:px-4">
      <div className="mx-auto w-full max-w-2xl">
        <Link href="/" className="mb-7 inline-flex items-baseline gap-2">
          <span className="font-serif text-2xl font-medium tracking-tight">TSync</span>
          <span className="text-xs text-muted">Thesis workspace</span>
        </Link>
        <div className="rounded-2xl border border-border bg-surface p-4 sm:p-8">
          <h1 className="text-xl sm:text-2xl font-medium tracking-tight">Request a faculty adviser</h1>
          <p className="mt-1 text-sm text-muted">
            Pick an adviser who is accepting requests, then describe your thesis group. Once they accept, your group channel
            is created and your leader receives an invite.
          </p>
          <div className="mt-6">
            <Suspense fallback={<FormLoading />}>
              <RequestFormLoader />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}

async function RequestFormLoader() {
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_faculty_directory");
  const faculty: FacultyOption[] = (data ?? []).map((f: { faculty_id: string; faculty_name: string; accepting: boolean }) => ({
    id: f.faculty_id,
    name: f.faculty_name,
    accepting: f.accepting,
  }));
  return <RequestForm faculty={faculty} />;
}
