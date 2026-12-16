import { notFound } from "next/navigation";
import { connection } from "next/server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { AdminUsers, type AdminUser, type Membership } from "@/components/admin/admin-users";
import type { Role } from "@/lib/types";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  await connection();
  const me = await getCurrentUser();
  if (!me?.isSuperadmin) notFound();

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
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="text-sm text-muted">
          {users.length} accounts. Change a role here. A user must be removed from their groups before their role can change.
        </p>
      </header>
      <AdminUsers users={users} currentUserId={me.id} />
    </div>
  );
}
