import Link from "next/link";
import { AuthForms } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { safeNext } from "@/lib/safe-next";

export const metadata = { title: "Create account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  return (
    <AuthShell title="Create your account" subtitle="Confirm your email before your first sign-in.">
      <AuthForms mode="signup" next={next} />
      <p className="mt-6 text-center text-sm text-muted">
        Already registered?{" "}
        <Link className="text-accent font-medium underline underline-offset-2" href={`/login?next=${encodeURIComponent(next)}`}>
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
