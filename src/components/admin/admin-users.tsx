"use client";

import { memo, useDeferredValue, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuLoaderCircle as Loader2, LuSearch as Search } from "react-icons/lu";
import { setUserRoleAction } from "@/app/(app)/admin/actions";
import { ROLE_LABEL, type AccountRole } from "@/lib/types";
import { queryKeys } from "@/lib/query/keys";
import { useUsersQuery, type AdminUserRow } from "@/lib/query/workspace";
import { ListPageSkeleton } from "@/components/ui/skeletons";

export type AdminUser = AdminUserRow;

const RELATION_LABEL: Record<string, string> = {
  adviser: "Adviser",
  co_adviser: "Co-adviser",
  consultant: "Consultant",
  leader: "Leader",
  member: "Member",
};

const ROLES: AccountRole[] = ["faculty", "advisee"];

export function AdminDirectory({ currentUserId, isSuperadmin }: { currentUserId: string; isSuperadmin: boolean }) {
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const { data, isPending, isError } = useUsersQuery(deferred);

  if (!isSuperadmin) {
    return (
      <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
        This page is only available to superadmins.
      </p>
    );
  }

  return (
    <div className="grid gap-4">
      <label className="relative max-w-sm">
        <span className="sr-only">Search users</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name or email"
          className="h-11 sm:h-10 w-full rounded-lg border border-border bg-surface pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
      </label>

      {isPending ? (
        <ListPageSkeleton rows={4} />
      ) : isError ? (
        <p className="text-sm text-danger">Could not load users. Try again in a moment.</p>
      ) : (data ?? []).length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">No users match this search.</p>
      ) : (
        <>
          <p className="text-xs tabular-nums text-muted">{(data ?? []).length} accounts</p>
          <ul className="grid gap-3">
            {(data ?? []).map((u) => (
              <UserRow key={u.id} user={u} isSelf={u.id === currentUserId} search={deferred} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const UserRow = memo(function UserRow({ user, isSelf, search }: { user: AdminUserRow; isSelf: boolean; search: string }) {
  const qc = useQueryClient();
  const key = queryKeys.users(search);
  const [role, setRole] = useState<AccountRole>(user.role);

  const mutation = useMutation({
    mutationFn: async (next: AccountRole) => {
      const res = await setUserRoleAction(user.id, next);
      if (!res.ok) throw new Error(res.error);
      return next;
    },
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<AdminUserRow[]>(key);
      qc.setQueryData<AdminUserRow[]>(key, (old = []) => old.map((u) => (u.id === user.id ? { ...u, role: next } : u)));
      setRole(next);
      return { previous, previousRole: user.role };
    },
    onError: (error, _next, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      if (ctx) setRole(ctx.previousRole);
      toast.error(error instanceof Error ? error.message : "Could not change the role.");
    },
    onSuccess: (next) => {
      qc.setQueryData<AdminUserRow[]>(key, (old = []) => old.map((u) => (u.id === user.id ? { ...u, role: next } : u)));
      toast.success(`Updated ${user.name} to ${ROLE_LABEL[next]}.`);
    },
    onSettled: () => {},
  });

  const pending = mutation.isPending;
  const dirty = role !== user.role;

  return (
    <li className="grid gap-3 rounded-xl border border-border bg-surface p-4 md:grid-cols-[1fr_auto] md:items-center">
      <div className="min-w-0">
        <p className="truncate font-medium">
          {user.name}
          {isSelf && <span className="text-muted"> (you)</span>}
        </p>
        <p className="truncate text-sm text-muted">{user.email}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {user.memberships.length === 0 && <span className="text-xs text-muted">No group links</span>}
          {user.memberships.map((m) => (
            <span
              key={`${m.group_id}-${m.relation}`}
              className={`rounded-md px-1.5 py-0.5 text-[11px] ${
                m.status === "pending" ? "border border-dashed border-border text-muted" : "bg-surface-2 text-muted"
              }`}
            >
              {m.group_name} · {RELATION_LABEL[m.relation] ?? m.relation}
              {m.status === "pending" ? " (pending)" : ""}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="sr-only" htmlFor={`role-${user.id}`}>Account type for {user.name}</label>
        <select
          id={`role-${user.id}`}
          value={role}
          disabled={isSelf || pending}
          onChange={(e) => setRole(e.target.value as AccountRole)}
          className="h-11 sm:h-10 w-full sm:w-auto rounded-lg border border-border bg-surface px-2 text-sm disabled:opacity-60"
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
        <button
          onClick={() => mutation.mutate(role)}
          disabled={!dirty || pending || isSelf}
          className="inline-flex h-11 sm:h-10 w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg disabled:opacity-40"
        >
          {pending && <Loader2 className="size-4 animate-spin" />} Save
        </button>
      </div>
    </li>
  );
});
