"use server";

import { z } from "zod";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { AiError, generateJsonWithFallback } from "@/lib/ai/gemini";
import {
  TIMETABLE_MAX_BYTES,
  TIMETABLE_MIME,
  TIMETABLE_PROMPT,
  blockSchema,
  extractionResponseSchema,
  extractionSchema,
  normalizeBlocks,
  type ScannedBlock,
} from "@/lib/ai/timetable";

export type ScanResult =
  | { ok: true; model: string; notes: string; blocks: ScannedBlock[] }
  | { ok: false; error: string };

export type ApplyResult = { ok: true; count: number } | { ok: false; error: string };

/** Runs one Gemini extraction for an uploaded timetable. Called only on an explicit user click. */
export async function scanTimetableAction(path: string, mime: string): Promise<ScanResult> {
  const me = await getCurrentUser();
  if (!me || me.role !== "faculty" || me.capabilities.length === 0) {
    return { ok: false, error: "Only approved faculty and consultants can scan timetables." };
  }
  if (!path.startsWith(`${me.id}/`)) return { ok: false, error: "Invalid file path." };
  if (!TIMETABLE_MIME[mime]) return { ok: false, error: "Upload a JPG, PNG, WebP image or a PDF." };

  const supabase = await createClient();
  const { data: file, error } = await supabase.storage.from("timetables").download(path);
  if (error || !file) return { ok: false, error: "The uploaded file could not be read. Upload it again." };
  if (file.size > TIMETABLE_MAX_BYTES) return { ok: false, error: "Files must be 10 MB or smaller." };

  const data = Buffer.from(await file.arrayBuffer()).toString("base64");

  let model: string;
  let json: unknown;
  try {
    ({ model, json } = await generateJsonWithFallback(
      [{ inline_data: { mime_type: mime, data } }, { text: TIMETABLE_PROMPT }],
      extractionResponseSchema,
    ));
  } catch (e) {
    return { ok: false, error: e instanceof AiError ? e.message : "The scan failed. Try again." };
  }

  const parsed = extractionSchema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, error: "The AI result was not readable. Try a clearer photo or a PDF export." };
  }
  const blocks = normalizeBlocks(parsed.data.blocks);

  // Saved so reloading or reviewing costs no further AI calls.
  await supabase.from("timetable_scans").insert({
    owner_id: me.id,
    file_path: path,
    model,
    parsed: { blocks, notes: parsed.data.notes },
  });

  return { ok: true, model, notes: parsed.data.notes, blocks };
}

/** Replaces the previous AI-extracted blocks with the reviewed list. Manual blocks are untouched. */
export async function applyTimetableAction(input: unknown): Promise<ApplyResult> {
  const parsed = z.array(blockSchema).max(120).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Some blocks are invalid. Check the times." };
  const blocks = normalizeBlocks(parsed.data);

  const me = await getCurrentUser();
  if (!me) return { ok: false, error: "Sign in again to continue." };
  if (me.role !== "faculty" || me.capabilities.length === 0) {
    return { ok: false, error: "Only approved faculty and consultants can update timetable blocks." };
  }
  const supabase = await createClient();

  const { error: delErr } = await supabase
    .from("availability_blocks")
    .delete()
    .eq("owner_id", me.id)
    .eq("source", "ai");
  if (delErr) return { ok: false, error: "The previous scan could not be cleared." };

  if (blocks.length > 0) {
    const { error } = await supabase.from("availability_blocks").insert(
      blocks.map((b) => ({
        owner_id: me.id,
        kind: "busy" as const,
        source: "ai" as const,
        day_of_week: b.day_of_week,
        start_time: b.start_time,
        end_time: b.end_time,
        label: b.label,
      })),
    );
    if (error) return { ok: false, error: "The blocks could not be saved." };
  }

  // No revalidatePath: the client refreshes after the action, and realtime pushes updates.
  return { ok: true, count: blocks.length };
}
