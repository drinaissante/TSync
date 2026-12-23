"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { FacultyCapability } from "@/lib/types";

export type DecideFacultyRequestResult =
  | {
      ok: true;
      request: {
        id: string;
        profileId: string;
        requestedRole: FacultyCapability;
        status: "pending" | "approved" | "rejected";
        note: string;
        decisionNote: string;
        decidedAt: string | null;
        createdAt: string;
      };
    }
  | { ok: false; error: string };

const input = z.object({
  requestId: z.string().uuid("Invalid request."),
  approve: z.boolean(),
  decisionNote: z.string().trim().max(500, "Keep the decision note under 500 characters.").optional().default(""),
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

export async function decideFacultyRoleRequestAction(raw: unknown): Promise<DecideFacultyRequestResult> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decide_faculty_role_request", {
    p_request_id: parsed.data.requestId,
    p_approve: parsed.data.approve,
    p_decision_note: parsed.data.decisionNote,
  });
  if (error) return { ok: false, error: error.message };

  const row = (Array.isArray(data) ? data[0] : data) as RawRow | null | undefined;
  if (!row?.id) return { ok: false, error: "The request could not be updated." };
  const requestedRole: FacultyCapability =
    row.requested_role === "co_adviser" ? "co_adviser" : row.requested_role === "consultant" ? "consultant" : "adviser";
  return {
    ok: true,
    request: {
      id: row.id,
      profileId: row.profile_id,
      requestedRole,
      status: row.status === "approved" ? "approved" : row.status === "rejected" ? "rejected" : "pending",
      note: row.note ?? "",
      decisionNote: row.decision_note ?? "",
      decidedAt: row.decided_at ?? null,
      createdAt: row.created_at,
    },
  };
}
