"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { TIMEZONES } from "@/lib/booking/timezones";

export type ProfileUpdateResult =
  | {
      ok: true;
      profile: { fullName: string; timezone: string; bufferMin: number };
      warning?: string;
    }
  | { ok: false; error: string };

const profileInput = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Enter your name.")
    .max(120, "Keep your name under 120 characters."),
  timezone: z.string().refine((value) => TIMEZONES.includes(value), "Choose a valid time zone."),
  bufferMin: z.coerce
    .number()
    .int("Buffer must be a whole number of minutes.")
    .min(0, "Buffer cannot be negative.")
    .max(60, "Keep the buffer at 60 minutes or less."),
});

/**
 * Updates the signed-in user's own editable profile fields only. Role and
 * superadmin status are never sent, and the database trigger still guards them.
 * Also refreshes auth metadata so the public landing header name stays in sync.
 */
export async function updateProfileAction(input: unknown): Promise<ProfileUpdateResult> {
  const parsed = profileInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const v = parsed.data;

  const supabase = await createClient();
  const { data: authData, error: authLookupError } = await supabase.auth.getUser();
  if (authLookupError || !authData.user) return { ok: false, error: "Sign in again to continue." };
  const userId = authData.user.id;

  const { data: existing, error: readError } = await supabase
    .from("profiles")
    .select("full_name, timezone, timezone_auto, booking_buffer_min")
    .eq("id", userId)
    .maybeSingle();
  if (readError || !existing) return { ok: false, error: "Could not load your profile." };

  const previous = existing as {
    full_name: string;
    timezone: string;
    timezone_auto: boolean;
    booking_buffer_min: number;
  };
  const timezoneChanged = v.timezone !== previous.timezone;
  const nameChanged = v.fullName !== previous.full_name;

  const update: Record<string, unknown> = {
    full_name: v.fullName,
    timezone: v.timezone,
    booking_buffer_min: v.bufferMin,
  };
  if (timezoneChanged) update.timezone_auto = false;

  const { data: updated, error: updateError } = await supabase
    .from("profiles")
    .update(update)
    .eq("id", userId)
    .select("id, full_name, timezone, booking_buffer_min")
    .single();
  if (updateError || !updated) {
    return { ok: false, error: updateError?.message || "Your profile could not be saved." };
  }

  const row = updated as { full_name: string; timezone: string; booking_buffer_min: number };
  let warning: string | undefined;
  if (nameChanged) {
    const { error: metaError } = await supabase.auth.updateUser({ data: { full_name: row.full_name } });
    if (metaError) {
      warning = "Profile saved, but the sign-in display name could not be refreshed. Sign out and back in to sync it.";
    }
  }

  return {
    ok: true,
    profile: { fullName: row.full_name, timezone: row.timezone, bufferMin: row.booking_buffer_min },
    warning,
  };
}
