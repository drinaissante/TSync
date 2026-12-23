import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/supabase/server";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

/**
 * The only server boundary for the workspace: auth cookie check once, then a persistent
 * client shell. Child route pages are thin markers; view switching happens client-side.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.confirmed) redirect("/login?error=confirm");
  void children;

  return (
    <WorkspaceShell
      user={{
        id: user.id,
        role: user.role,
        capabilities: user.capabilities,
        fullName: user.fullName,
        isSuperadmin: user.isSuperadmin,
      }}
    />
  );
}
