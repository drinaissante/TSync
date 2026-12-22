"use client";

import { memo, useTransition } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuLoaderCircle as Loader2 } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { ROLE_LABEL, type Role } from "@/lib/types";
import { LocalTime } from "@/components/ui/local-time";
import { useNow } from "@/lib/hooks/use-now";

export type InviteRow = {
  id: string;
  targetRole: Role;
  targetSubRole: "leader" | "member" | null;
  maxUses: number;
  useCount: number;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  groupName: string;
};

export function InvitesList({ invites }: { invites: InviteRow[] }) {
  if (invites.length === 0) {
    return (
      <div className="grid place-items-center gap-2 rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">
        <p className="font-serif text-lg font-medium text-fg">No invite links yet</p>
        <p>Create one from a group channel.</p>
      </div>
    );
  }
  return (
    <ul className="grid gap-3">
      {invites.map((i) => (
        <InviteCard key={i.id} invite={i} />
      ))}
    </ul>
  );
}

const InviteCard = memo(function InviteCard({ invite: i }: { invite: InviteRow }) {
  const qc = useQueryClient();
  const [pending, startTransition] = useTransition();

  const now = useNow();
  const expired = now > 0 && new Date(i.expiresAt).getTime() <= now;
  const exhausted = i.useCount >= i.maxUses;
  const status = i.revokedAt ? "Revoked" : expired ? "Expired" : exhausted ? "Limit reached" : "Active";
  const active = status === "Active";
  const roleLabel =
    i.targetRole === "advisee"
      ? i.targetSubRole === "leader"
        ? "Student leader"
        : "Student member"
      : ROLE_LABEL[i.targetRole];

  function revoke() {
    if (!window.confirm("Revoke this link? Anyone with it will no longer be able to join.")) return;
    startTransition(async () => {
      const { data, error } = await createClient()
        .from("invite_links")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", i.id)
        .select("id");
      if (error || !data?.length) {
        toast.error(error?.message ? `Could not revoke: ${error.message}` : "Could not revoke this link.");
        return;
      }
      toast.success("Invite revoked.");
      qc.invalidateQueries({ queryKey: ["invites"] });
    });
  }

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="truncate font-medium">
          {i.groupName} · {roleLabel}
        </p>
        <p className="text-xs text-muted">
          Used <span className="font-mono">{i.useCount}</span> of <span className="font-mono">{i.maxUses}</span> ·{" "}
          {expired ? "expired" : "expires"} <LocalTime value={i.expiresAt} kind="date" /> · created{" "}
          <LocalTime value={i.createdAt} kind="date" />
        </p>
      </div>
      <div className="flex items-center gap-3">
        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${active ? "text-success" : "text-muted"}`}>
          <span className="size-1.5 rounded-full bg-current" /> {status}
        </span>
        {active && (
          <button
            onClick={revoke}
            disabled={pending}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-danger/40 px-3 text-xs font-medium text-danger hover:bg-surface-2 transition-colors disabled:opacity-60"
          >
            {pending && <Loader2 className="size-3 animate-spin" />} Revoke
          </button>
        )}
      </div>
    </li>
  );
});
