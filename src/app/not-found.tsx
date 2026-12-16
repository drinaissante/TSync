import Link from "next/link";
import { connection } from "next/server";

export default async function NotFound() {
  // Dynamic rendering is required so Next.js can attach the per-request CSP nonce.
  await connection();
  return (
    <div className="min-h-dvh grid place-items-center px-4">
      <div className="grid gap-3 rounded-2xl border border-border bg-surface p-8 text-center">
        <p className="text-sm text-muted">404</p>
        <h1 className="text-xl font-semibold">Page not found</h1>
        <Link href="/" className="text-sm font-medium text-accent underline underline-offset-2">
          Back to TSync
        </Link>
      </div>
    </div>
  );
}
