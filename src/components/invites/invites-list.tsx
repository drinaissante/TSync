"use client";

import { memo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuLoaderCircle as Loader2 } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { ROLE_LABEL } from "@/lib/types";
import { LocalTime } from "@/components/ui/local-time";
import { useNow } from "@/lib/hooks/use-now";
import { queryKeys } from "@/lib/query/keys";
import type { InviteRow } from "@/lib/query/workspace";

export type { InviteRow };

export function InvitesList({ invites, profileId }: { invites: InviteRow[]; profileId: string }) {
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
        <InviteCard key={i.id} invite={i} profileId={profileId} />
      ))}
    </ul>
  );
}

const InviteCard = memo(function InviteCard({ invite: i, profileId }: { invite: InviteRow; profileId: string }) {
  const qc = useQueryClient();
  const key = queryKeys.invites(profileId);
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

  const revokeMutation = useMutation({
    mutationFn: async () => {
      const revokedAt = new Date().toISOString();
      const { data, error } = await createClient()
        .from("invite_links")
        .update({ revoked_at: revokedAt })
        .eq("id", i.id)
        .select("id, revoked_at");
      if (error || !data?.length) throw new Error(error?.message ?? "Could not revoke this link.");
      return data[0].revoked_at ?? revokedAt;
    },
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<InviteRow[]>(key);
      qc.setQueryData<InviteRow[]>(key, (old = []) =>
        old.map((x) => (x.id === i.id ? { ...x, revokedAt: new Date().toISOString() } : x)),
      );
      return { previous };
    },
    onError: (error, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      toast.error(error instanceof Error ? error.message : "Could not revoke this link.");
    },
    onSuccess: (revokedAt) => {
      qc.setQueryData<InviteRow[]>(key, (old = []) => old.map((x) => (x.id === i.id ? { ...x, revokedAt } : x)));
      toast.success("Invite revoked.");
    },
    onSettled: () => {},
  });
  const pending = revokeMutation.isPending;

  function revoke() {
    if (pending) return;
    if (!window.confirm("Revoke this link? Anyone with it will no longer be able to join.")) return;
    revokeMutation.mutate();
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
            className="inline-flex h-11 sm:h-9 items-center gap-2 rounded-lg border border-danger/40 px-3 text-xs font-medium text-danger hover:bg-surface-2 transition-colors disabled:opacity-60"
          >
            {pending && <Loader2 className="size-3 animate-spin" />} Revoke
          </button>
        )}
      </div>
    </li>
  );
});
