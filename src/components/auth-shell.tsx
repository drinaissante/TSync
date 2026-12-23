import Link from "next/link";

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh grid place-items-center px-1.5 py-10 sm:px-4">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-7 inline-flex items-baseline gap-2">
          <span className="font-serif text-2xl font-medium tracking-tight">TSync</span>
          <span className="text-xs text-muted">Thesis workspace</span>
        </Link>
        <div className="rounded-2xl border border-border bg-surface p-4 sm:p-8">
          <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
