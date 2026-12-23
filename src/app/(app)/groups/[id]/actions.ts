"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { validatePaperLink } from "@/lib/validation/paper";

export type ActionResult =
  | {
      ok: true;
      message?: string;
      version?: { id: string; versionNo: number; createdAt: string; changeSummary: string | null };
    }
  | { ok: false; error: string };

const uuid = z.string().uuid();

/** Adds the next paper version. The leader's RLS policy decides who may write. */
export async function addPaperVersionAction(input: {
  groupId: string;
  kind: "file" | "link";
  storagePath?: string;
  externalUrl?: string;
  notes: string;
  changeSummary?: string;
}): Promise<ActionResult> {
  const groupId = uuid.safeParse(input.groupId);
  if (!groupId.success) return { ok: false, error: "Invalid group." };
  const notes = (input.notes ?? "").trim().slice(0, 1000);
  const changeSummary = (input.changeSummary ?? "").trim().slice(0, 500) || null;

  let storagePath: string | null = null;
  let externalUrl: string | null = null;

  if (input.kind === "file") {
    if (!input.storagePath?.startsWith(`${groupId.data}/`)) return { ok: false, error: "Invalid upload path." };
    storagePath = input.storagePath;
  } else {
    const checked = validatePaperLink(input.externalUrl ?? "");
    if ("error" in checked) return { ok: false, error: checked.error };
    externalUrl = checked.url;
  }

  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return { ok: false, error: "Sign in again to continue." };

  const { data: paper, error: paperErr } = await supabase
    .from("papers")
    .select("id")
    .eq("group_id", groupId.data)
    .maybeSingle();
  if (paperErr || !paper) return { ok: false, error: "This group has no paper slot yet." };

  const { data: latest } = await supabase
    .from("paper_versions")
    .select("version_no")
    .eq("paper_id", paper.id)
    .order("version_no", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextNo = (latest?.version_no ?? 0) + 1;
  const { data: inserted, error } = await supabase
    .from("paper_versions")
    .insert({
      paper_id: paper.id,
      version_no: nextNo,
      storage_path: storagePath,
      external_url: externalUrl,
      notes,
      change_summary: changeSummary,
      uploaded_by: user.user.id,
    })
    .select("id, version_no, created_at, change_summary")
    .single();
  if (error || !inserted) return { ok: false, error: "You do not have permission to publish a version for this paper." };

  return {
    ok: true,
    message: `Version ${nextNo} published.`,
    version: {
      id: inserted.id,
      versionNo: inserted.version_no,
      createdAt: inserted.created_at,
      changeSummary: (inserted.change_summary as string | null) ?? null,
    },
  };
}

/** Posts a channel message. RLS checks channel membership. */
export async function postMessageAction(groupId: string, body: string): Promise<ActionResult> {
  if (!uuid.safeParse(groupId).success) return { ok: false, error: "Invalid group." };
  const text = body.trim();
  if (!text) return { ok: false, error: "Write something first." };
  if (text.length > 2000) return { ok: false, error: "Messages are limited to 2000 characters." };

  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return { ok: false, error: "Sign in again to continue." };

  const { data, error } = await supabase
    .from("messages")
    .insert({ group_id: groupId, author_id: user.user.id, body: text })
    .select("id, body, created_at, author_id")
    .single();
  if (error || !data) return { ok: false, error: "Message could not be sent." };
  return { ok: true, message: data.id };
}
