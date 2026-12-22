"use client";

import { memo, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LuLoaderCircle as Loader2, LuSearch as Search } from "react-icons/lu";
import { setUserRoleAction } from "@/app/(app)/admin/actions";
import { ROLE_LABEL, type Role } from "@/lib/types";

export type Membership = {
  group_id: string;
  group_name: string;
  relation: "adviser" | "co_adviser" | "consultant" | "leader" | "member";
  status: "pending" | "accepted" | "rejected";
};

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
  memberships: Membership[];
};

const RELATION_LABEL: Record<Membership["relation"], string> = {
  adviser: "Adviser",
  co_adviser: "Co-adviser",
  consultant: "Consultant",
  leader: "Leader",
  member: "Member",
};

const ROLES: Role[] = ["adviser", "co_adviser", "consultant", "advisee"];

export function AdminUsers({ users, currentUserId }: { users: AdminUser[]; currentUserId: string }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  }, [users, query]);

  return (
    <section className="grid gap-4">
      <label className="relative max-w-sm">
        <span className="sr-only">Search users</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name or email"
          className="h-10 w-full rounded-lg border border-border bg-surface pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
      </label>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">No users match this search.</p>
      ) : (
        <ul className="grid gap-3">
          {filtered.map((u) => (
            <UserRow key={u.id} user={u} isSelf={u.id === currentUserId} />
          ))}
        </ul>
      )}
    </section>
  );
}

const UserRow = memo(function UserRow({ user, isSelf }: { user: AdminUser; isSelf: boolean }) {
  const router = useRouter();
  const [role, setRole] = useState<Role>(user.role);
  const [pending, startTransition] = useTransition();
  const dirty = role !== user.role;

  function save() {
    startTransition(async () => {
      const res = await setUserRoleAction(user.id, role);
      if (res.ok) {
        toast.success(`Updated ${user.name} to ${ROLE_LABEL[role]}.`);
        router.refresh();
      } else {
        setRole(user.role);
        toast.error(res.error);
      }
    });
  }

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
              {m.group_name} · {RELATION_LABEL[m.relation]}
              {m.status === "pending" ? " (pending)" : ""}
            </span>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <label className="sr-only" htmlFor={`role-${user.id}`}>Role for {user.name}</label>
        <select
          id={`role-${user.id}`}
          value={role}
          disabled={isSelf || pending}
          onChange={(e) => setRole(e.target.value as Role)}
          className="h-10 rounded-lg border border-border bg-surface px-2 text-sm disabled:opacity-60"
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
        <button
          onClick={save}
          disabled={!dirty || pending || isSelf}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg disabled:opacity-40"
        >
          {pending && <Loader2 className="size-4 animate-spin" />} Save
        </button>
      </div>
    </li>
  );
});
