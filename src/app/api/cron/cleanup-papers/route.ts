import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const BATCH = 100;

/**
 * Daily cleanup of paper files that were uploaded but never saved as a version.
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Other callers get 401.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("orphaned_paper_files", { p_older_than: "1 day" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const names = ((data ?? []) as { file_name: string }[]).map((r) => r.file_name);
  let removed = 0;
  const failed: string[] = [];

  for (let i = 0; i < names.length; i += BATCH) {
    const chunk = names.slice(i, i + BATCH);
    const { data: removedRows, error: rmErr } = await admin.storage.from("papers").remove(chunk);
    if (rmErr) failed.push(...chunk);
    else removed += removedRows?.length ?? 0;
  }

  return NextResponse.json({ found: names.length, removed, failed });
}
