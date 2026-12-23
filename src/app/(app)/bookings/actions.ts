"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { validateMeetingLink } from "@/lib/booking/meeting-link";

export type BookingResult = { ok: true; consultationId: string } | { ok: false; error: string };
export type PlainResult = { ok: true } | { ok: false; error: string };
export type RescheduleResult =
  | {
      ok: true;
      consultation: { id: string; startsAt: string; durationMin: number; status: "booked" | "cancelled" };
    }
  | { ok: false; error: string };

const rescheduleInput = z.object({
  consultationId: z.string().uuid("Invalid booking."),
  startsAt: z.string().datetime({ offset: true, message: "Choose a new time." }),
  durationMin: z.union([z.literal(30), z.literal(45), z.literal(60)], {
    message: "Duration must be 30, 45, or 60 minutes.",
  }),
  reason: z.string().trim().max(240, "Keep the reason under 240 characters.").optional().default(""),
});

export async function rescheduleConsultationAction(input: unknown): Promise<RescheduleResult> {
  const parsed = rescheduleInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reschedule_consultation", {
    p_consultation_id: v.consultationId,
    p_new_starts_at: v.startsAt,
    p_new_duration_min: v.durationMin,
    p_reason: v.reason || null,
  });
  if (error) {
    if (error.code === "23P01" || /no longer available|overlap|conflict/i.test(error.message)) {
      return { ok: false, error: "Selected slot is no longer available." };
    }
    return { ok: false, error: error.message || "Could not reschedule this consultation." };
  }

  const raw = (Array.isArray(data) ? data[0] : data) as
    | { id?: string; starts_at?: string; duration_min?: number; status?: string }
    | null
    | undefined;
  if (!raw?.id || !raw.starts_at || typeof raw.duration_min !== "number") {
    return { ok: false, error: "The consultation could not be rescheduled." };
  }
  return {
    ok: true,
    consultation: {
      id: raw.id,
      startsAt: raw.starts_at,
      durationMin: raw.duration_min,
      status: raw.status === "cancelled" ? "cancelled" : "booked",
    },
  };
}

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
