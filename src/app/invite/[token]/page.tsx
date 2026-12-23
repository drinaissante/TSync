import { redirect } from "next/navigation";
import { LuTriangleAlert as AlertTriangle } from "react-icons/lu";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { AuthForms } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { ROLE_LABEL, type Role } from "@/lib/types";

export const metadata = { title: "Join your thesis group" };

const REASONS: Record<string, string> = {
  revoked: "This invite was revoked by the sender.",
  expired: "This invite link has expired. Ask the sender for a new one.",
  limit_reached: "This invite has reached its maximum number of uses.",
};

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const next = `/invite/${token}`;

  const { data: previewRows } = await supabase.rpc("invite_preview", { p_token: token });
  const preview = previewRows?.[0];
  if (!preview) return <InviteError message="This invite link is not valid." />;
  if (!preview.valid) return <InviteError message={REASONS[preview.reason ?? ""] ?? "This invite link is not available."} />;

  const user = await getCurrentUser();
  if (user && user.confirmed) {
    const { data: groupId, error } = await supabase.rpc("redeem_invite", { p_token: token });
    if (error || !groupId) return <InviteError message={error?.message ?? "Could not join this group."} />;
    redirect(`/groups/${groupId}`);
  }

  const roleLabel = ROLE_LABEL[preview.target_role as Role];
  return (
    <AuthShell
      title={`Join ${preview.group_name}`}
      subtitle={`You were invited as ${preview.target_role === "advisee" && preview.target_sub_role === "leader" ? "a group leader" : roleLabel.toLowerCase()}. Sign in or create an account to continue.`}
    >
      {user && !user.confirmed && (
        <p className="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          Confirm your email first, then open this link again.
        </p>
      )}
      <AuthForms mode="signup" next={next} inviteRole={preview.target_role} />
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account? <a className="text-accent underline underline-offset-2" href={`/login?next=${encodeURIComponent(next)}`}>Sign in</a>
      </p>
    </AuthShell>
  );
}

function InviteError({ message }: { message: string }) {
  return (
    <div className="min-h-dvh grid place-items-center px-4">
      <div className="max-w-md w-full rounded-2xl border border-border bg-surface p-6 text-center grid gap-3">
        <AlertTriangle className="size-10 mx-auto text-warning" />
        <h1 className="font-serif text-lg font-medium">Invite unavailable</h1>
        <p className="text-sm text-muted">{message}</p>
        <a href="/login" className="text-accent underline underline-offset-2 text-sm">Go to sign in</a>
      </div>
    </div>
  );
}
