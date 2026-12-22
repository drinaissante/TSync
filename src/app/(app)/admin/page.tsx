import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { AdminUsers, type AdminUser, type Membership } from "@/components/admin/admin-users";
import type { Role } from "@/lib/types";
import { ListPageSkeleton } from "@/components/ui/skeletons";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  await connection();
  const me = await getCurrentUser();
  if (!me?.isSuperadmin) notFound();

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-3xl font-medium">Admin</h1>
        <p className="mt-1 text-sm text-muted">
          Change a role here. A user must be removed from their groups before their role can change.
        </p>
      </header>
      <Suspense fallback={<ListPageSkeleton rows={4} />}>
        <AdminUsersLoader currentUserId={me.id} />
      </Suspense>
    </div>
  );
}

async function AdminUsersLoader({ currentUserId }: { currentUserId: string }) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_list_users");
  if (error) throw new Error("Could not load users. " + error.message);

  const users: AdminUser[] = (data ?? []).map((row: {
    user_id: string;
    user_name: string;
    user_email: string;
    user_role: Role;
    user_created_at: string;
    user_memberships: Membership[] | null;
  }) => ({
    id: row.user_id,
    name: row.user_name,
    email: row.user_email,
    role: row.user_role,
    createdAt: row.user_created_at,
    memberships: row.user_memberships ?? [],
  }));

  return (
    <>
      <p className="text-xs tabular-nums text-muted">{users.length} accounts</p>
      <AdminUsers users={users} currentUserId={currentUserId} />
    </>
  );
}
