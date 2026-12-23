"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { validateMeetingLink } from "@/lib/booking/meeting-link";

export type BookingResult = { ok: true; consultationId: string } | { ok: false; error: string };
export type PlainResult = { ok: true } | { ok: false; error: string };

const bookingInput = z
  .object({
    groupId: z.string().uuid("Choose a group."),
    hostId: z.string().uuid("Choose a host."),
    startsAt: z.string().datetime({ offset: true, message: "Choose a time slot." }),
    durationMin: z.union([z.literal(30), z.literal(45), z.literal(60)]),
    mode: z.enum(["face_to_face", "online"]),
    room: z.string().trim().max(120).default(""),
    onlineChoice: z.enum(["paste", "internal"]).optional(),
    meetingLink: z.string().trim().max(300).default(""),
  })
  .superRefine((v, ctx) => {
    if (v.mode === "face_to_face" && !v.room) {
      ctx.addIssue({ code: "custom", path: ["room"], message: "Enter a room or location." });
    }
    if (v.mode === "online" && !v.onlineChoice) {
      ctx.addIssue({ code: "custom", path: ["onlineChoice"], message: "Choose a meeting link option." });
    }
  });

export async function bookConsultationAction(input: unknown): Promise<BookingResult> {
  const parsed = bookingInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const v = parsed.data;

  let link: string | null = null;
  if (v.mode === "online" && v.onlineChoice === "paste") {
    const checked = validateMeetingLink(v.meetingLink);
    if ("error" in checked) return { ok: false, error: checked.error };
    link = checked.url;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("book_consultation", {
    p_group_id: v.groupId,
    p_host_id: v.hostId,
    p_starts_at: v.startsAt,
    p_duration_min: v.durationMin,
    p_mode: v.mode,
    p_room: v.mode === "face_to_face" ? v.room : null,
    p_meeting_link: link,
    p_internal_code: v.mode === "online" && v.onlineChoice === "internal",
  });
  if (error) return { ok: false, error: error.message };

  const row = (data as { out_consultation_id: string }[] | null)?.[0];
  if (!row) return { ok: false, error: "Booking could not be saved." };

  return { ok: true, consultationId: row.out_consultation_id };
}

export async function cancelConsultationAction(id: string): Promise<PlainResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Invalid booking." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_consultation", { p_id: id });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function addConsultationNoteAction(
  consultationId: string,
  body: string,
): Promise<{ ok: true; note?: { id: string; createdAt: string } } | { ok: false; error: string }> {
  if (!z.string().uuid().safeParse(consultationId).success) return { ok: false, error: "Invalid booking." };
  const text = body.trim();
  if (!text) return { ok: false, error: "Write something first." };
  if (text.length > 2000) return { ok: false, error: "Notes are limited to 2000 characters." };

  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return { ok: false, error: "Sign in again to continue." };

  const { data, error } = await supabase
    .from("consultation_notes")
    .insert({ consultation_id: consultationId, author_id: user.user.id, body: text })
    .select("id, created_at")
    .single();
  if (error || !data) return { ok: false, error: "The note could not be saved." };
  return { ok: true, note: { id: data.id, createdAt: data.created_at } };
}
