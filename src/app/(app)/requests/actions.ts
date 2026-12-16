"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type RequestActionResult = { ok: true; groupId: string | null } | { ok: false; error: string };

export async function decideRequestAction(id: string, accept: boolean, note: string): Promise<RequestActionResult> {
  const parsed = z.object({ id: z.string().uuid(), note: z.string().max(500) }).safeParse({ id, note });
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decide_access_request", {
    p_id: parsed.data.id,
    p_accept: accept,
    p_note: parsed.data.note.trim(),
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/requests");
  revalidatePath("/groups");
  return { ok: true, groupId: (data as string | null) ?? null };
}

export async function requestGroupByCodeAction(code: string, note: string): Promise<RequestActionResult> {
  const parsed = z
    .object({ code: z.string().trim().min(4, "Enter the group code.").max(64), note: z.string().max(3000) })
    .safeParse({ code, note });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_group_consultant_by_code", {
    p_code: parsed.data.code,
    p_note: parsed.data.note.trim(),
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/requests");
  return { ok: true, groupId: null };
}
