import Link from "next/link";
import { connection } from "next/server";
import { LuArrowRight as ArrowRight } from "react-icons/lu";
import { AppFooter } from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";

const NOTES = [
  {
    title: "One channel per thesis group",
    body: "Discussion, members and pinned papers together, so nobody hunts through threads for the latest draft.",
  },
  {
    title: "Review status you can trust",
    body: "Every version records the adviser or co-adviser who opened it and when. Unreviewed drafts stay visible.",
  },
  {
    title: "Consultations that fit the timetable",
    body: "Set weekly availability, scan a timetable for busy blocks, and book face-to-face or online slots.",
  },
];

export default async function Home() {
  // Dynamic rendering is required so Next.js can attach the per-request CSP nonce.
  await connection();
  // Lightweight local JWT check: lets the landing page reflect an existing session without blocking or signing out.
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims as
    | { sub?: string; email?: string; user_metadata?: { full_name?: string } }
    | undefined;
  const signedIn = !!claims?.sub;
  const displayName =
    claims?.user_metadata?.full_name?.trim() || (claims?.email ? claims.email.split("@")[0] : "") || "Your workspace";
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" prefetch={false} className="inline-flex h-11 shrink-0 items-center font-serif text-xl font-medium tracking-tight">
          TSync
        </Link>
        {signedIn ? (
          <Link
            href="/dashboard"
            prefetch={false}
            title="Open your dashboard"
            className="inline-flex h-11 max-w-44 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium hover:bg-surface-2 transition-colors sm:max-w-56"
          >
            <span className="truncate">{displayName}</span>
            <span className="hidden shrink-0 text-xs font-normal text-muted sm:inline">Dashboard</span>
          </Link>
        ) : (
          <Link href="/login" className="inline-flex h-11 items-center px-2 text-sm font-medium text-accent hover:underline underline-offset-4">
            Sign in
          </Link>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-20">
        <section className="max-w-3xl">
          <p className="text-sm text-muted">Thesis consultation workspace</p>
          <h1 className="mt-3 text-3xl sm:text-5xl font-medium tracking-tight text-balance">
            Keep every draft, review and consultation in one place.
          </h1>
          <p className="mt-4 max-w-2xl text-base text-muted">
            For advisers, co-advisers, consultants and thesis groups: pinned papers with version history, view
            receipts, and consultations booked around your timetable.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            {signedIn ? (
              <Link
                href="/dashboard"
                prefetch={false}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-sm font-medium text-accent-fg"
              >
                Open workspace <ArrowRight className="size-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/signup"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-sm font-medium text-accent-fg"
                >
                  Create account <ArrowRight className="size-4" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex h-11 items-center justify-center rounded-lg border border-border px-5 text-sm font-medium hover:bg-surface-2 transition-colors"
                >
                  I already have an account
                </Link>
              </>
            )}
          </div>
        </section>

        <ChannelPreview />

        <section className="mt-14 grid gap-8 border-t border-border pt-6 sm:grid-cols-3">
          {NOTES.map((n, i) => (
            <div key={n.title}>
              <p className="font-mono text-xs text-accent">{String(i + 1).padStart(2, "0")}</p>
              <h2 className="mt-2 text-base font-medium">{n.title}</h2>
              <p className="mt-1 text-sm text-muted">{n.body}</p>
            </div>
          ))}
        </section>
      </main>
      <AppFooter />
    </div>
  );
}

/** A flat, minimal view of the group channel: header, pinned-paper folio, thread and consultation. */
function ChannelPreview() {
  return (
    <section aria-label="Example thesis group channel" className="mt-12 overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <p className="text-xs text-muted">Thesis group channel</p>
          <p className="truncate text-sm font-medium">Adaptive Timetabling · Group 4</p>
        </div>

        <p className="hidden shrink-0 font-mono text-[11px] text-muted sm:block">Demo preview</p>
      </div>

      <div className="grid gap-0 md:grid-cols-[1fr_15rem]">
        <div className="grid min-w-0 gap-5 p-4 sm:p-5">
          <div className="rounded-xl border border-border bg-bg p-4">
            <p className="text-xs text-muted">Pinned paper · <span className="font-mono">v2</span></p>
            <div className="mt-2 border-l-2 border-accent pl-3">
              <p className="font-serif text-lg leading-snug">Adaptive Timetabling for Thesis Consultations</p>
              <p className="mt-1 text-xs text-muted">Revised methodology and added the evaluation plan.</p>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-success">
                <span className="size-1.5 rounded-full bg-current" />
                Viewed by Dr. Ana Santos · 14 Dec, 10:42
              </p>
            </div>
          </div>

          <div className="grid gap-3">
            <div>
              <p className="text-[11px] text-muted">Mia Tan · 13 Dec, 13:05</p>
              <p className="mt-1 max-w-[85%] rounded-xl bg-surface-2 px-3 py-2 text-sm">
                Uploaded v2 with the revised methodology. Ready for review.
              </p>
            </div>
            <div className="justify-self-end">
              <p className="text-right text-[11px] text-muted">Dr. Ana Santos · 14 Dec, 10:44</p>
              <p className="mt-1 max-w-[85%] justify-self-end rounded-xl bg-accent px-3 py-2 text-sm text-accent-fg">
                Read it. Let&apos;s discuss the sample size on Thursday.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm">Consultation with Dr. Ana Santos</p>
              <p className="text-xs text-muted">Thu 18 Dec · 10:00 · 30 min · Online meeting link</p>
            </div>
            <span className="hidden shrink-0 font-mono text-[11px] text-muted sm:inline">Booked</span>
          </div>
        </div>

        <aside className="hidden border-l border-border p-4 md:grid md:content-start md:gap-4">
          <div>
            <p className="text-xs font-medium text-muted">Members</p>
            <ul className="mt-2 grid gap-2 text-sm">
              <li className="flex items-center justify-between gap-2">
                <span className="truncate">Mia Tan</span>
                <span className="text-xs text-muted">Leader</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="truncate">Luis Park</span>
                <span className="text-xs text-muted">Member</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="truncate">Dr. Ana Santos</span>
                <span className="text-xs text-muted">Adviser</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="truncate">Engr. Carla Reyes</span>
                <span className="text-xs text-muted">Consultant</span>
              </li>
            </ul>
          </div>
          <div className="border-t border-border pt-3">
            <p className="text-xs font-medium text-muted">Review receipt</p>
            <p className="mt-1 font-mono text-xs">v2 · viewed 14 Dec</p>
            <p className="mt-1 text-xs text-muted">Unreviewed versions stay marked until an adviser opens them.</p>
          </div>
        </aside>
      </div>
    </section>
  );
}
