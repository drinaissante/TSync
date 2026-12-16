import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { getCurrentUser } from "@/lib/supabase/server";
import { signOutAction } from "@/app/(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.confirmed) redirect("/login?error=confirm");

  return (
    <AppShell role={user.role} isSuperadmin={user.isSuperadmin} displayName={user.fullName} signOutAction={signOutAction}>
      {children}
    </AppShell>
  );
}
