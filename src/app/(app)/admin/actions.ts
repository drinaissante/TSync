"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const input = z.object({
  userId: z.string().uuid(),
  role: z.enum(["faculty", "advisee"]),
});

export async function setUserRoleAction(userId: string, role: string) {
  const parsed = input.safeParse({ userId, role });
  if (!parsed.success) return { ok: false as const, error: "Invalid account type change." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_role", {
    p_user: parsed.data.userId,
    p_role: parsed.data.role,
  });
  if (error) return { ok: false as const, error: error.message };

  return { ok: true as const };
}
