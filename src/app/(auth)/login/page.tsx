import Link from "next/link";
import { AuthForms } from "@/components/auth-forms";
import { AuthShell } from "@/components/auth-shell";
import { safeNext } from "@/lib/safe-next";

export const metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  confirm: "That confirmation link is invalid or has expired. Request a new one below.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  return (
    <AuthShell title="Sign in" subtitle="Use your confirmed email and password.">
      {sp.error && ERRORS[sp.error] && (
        <p role="alert" className="mb-4 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
          {ERRORS[sp.error]}
        </p>
      )}
      <AuthForms mode="login" next={next} />
      <p className="mt-6 text-center text-sm text-muted">
        New here?{" "}
        <Link className="text-accent font-medium underline underline-offset-2" href={`/signup?next=${encodeURIComponent(next)}`}>
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
