"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FacultyCapability } from "@/lib/types";

export type FacultyRequestActionRow = {
  id: string;
  profileId: string;
  requestedRole: FacultyCapability;
  status: "pending" | "approved" | "rejected";
  note: string;
  decisionNote: string;
  decidedAt: string | null;
  createdAt: string;
};

export type SubmitFacultyRequestResult =
  | { ok: true; request: FacultyRequestActionRow }
  | { ok: false; error: string };

const input = z.object({
  requestedRole: z.enum(["adviser", "co_adviser", "consultant"]),
  note: z.string().trim().max(500, "Keep the note under 500 characters.").optional().default(""),
});

type RawRow = {
  id: string;
  profile_id: string;
  requested_role: string;
  status: string;
  note: string | null;
  decision_note: string | null;
  decided_at: string | null;
  created_at: string;
};

function mapFacultyRequestRow(row: RawRow): FacultyRequestActionRow {
  const role: FacultyCapability =
    row.requested_role === "co_adviser" ? "co_adviser" : row.requested_role === "consultant" ? "consultant" : "adviser";
  return {
    id: row.id,
    profileId: row.profile_id,
    requestedRole: role,
    status: row.status === "approved" ? "approved" : row.status === "rejected" ? "rejected" : "pending",
    note: row.note ?? "",
    decisionNote: row.decision_note ?? "",
    decidedAt: row.decided_at ?? null,
    createdAt: row.created_at,
  };
}

export async function submitFacultyRoleRequestAction(raw: unknown): Promise<SubmitFacultyRequestResult> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_faculty_role_request", {
    p_requested_role: parsed.data.requestedRole,
    p_note: parsed.data.note,
  });
  if (error) return { ok: false, error: error.message };

  const row = (Array.isArray(data) ? data[0] : data) as RawRow | null | undefined;
  if (!row?.id) return { ok: false, error: "The role request could not be saved." };
  return { ok: true, request: mapFacultyRequestRow(row) };
}
