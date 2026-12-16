"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const input = z.object({
  userId: z.string().uuid(),
  role: z.enum(["adviser", "co_adviser", "consultant", "advisee"]),
});

export async function setUserRoleAction(userId: string, role: string) {
  const parsed = input.safeParse({ userId, role });
  if (!parsed.success) return { ok: false as const, error: "Invalid role change." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_role", {
    p_user: parsed.data.userId,
    p_role: parsed.data.role,
  });
  if (error) return { ok: false as const, error: error.message };

  revalidatePath("/admin");
  return { ok: true as const };
}
