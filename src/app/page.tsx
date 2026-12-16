import Link from "next/link";
import { connection } from "next/server";
import { LuArrowRight as ArrowRight, LuMessagesSquare as MessagesSquare, LuFileText as FileText, LuCalendarClock as CalendarClock, LuShieldCheck as ShieldCheck } from "react-icons/lu";
import { AppFooter } from "@/components/app-shell";

const FEATURES = [
  { icon: MessagesSquare, title: "Channel per thesis group", body: "One workspace for discussion, members and consultations." },
  { icon: FileText, title: "Pinned paper with versions", body: "Upload PDFs or DOCX, or link a document. See who has viewed the latest draft." },
  { icon: CalendarClock, title: "Smart consultation booking", body: "Scan a timetable with AI, then book face-to-face or online slots." },
  { icon: ShieldCheck, title: "Role-aware access", body: "Advisers, co-advisers, consultants and advisees each see only what they need." },
];

export default async function Home() {
  // Dynamic rendering is required so Next.js can attach the per-request CSP nonce.
  await connection();
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="flex items-center justify-between px-4 h-14 max-w-6xl w-full mx-auto">
        <span className="flex items-center gap-2 font-semibold">
          <span className="grid place-items-center size-8 rounded-lg bg-accent text-accent-fg text-sm">T</span>
          TSync
        </span>
        <Link href="/login" className="text-sm font-medium text-accent">Sign in</Link>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-10 pb-16">
        <section className="max-w-2xl">
          <p className="text-sm font-medium text-accent">Thesis consultation workspace</p>
          <h1 className="mt-2 text-3xl sm:text-5xl font-semibold tracking-tight text-balance">
            Keep every thesis group, paper and consultation in one place.
          </h1>
          <p className="mt-4 text-muted text-base sm:text-lg">
            Built for advisers, co-advisers, consultants and students.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <Link href="/signup" className="h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 text-accent-fg font-medium">
              Create account <ArrowRight className="size-4" />
            </Link>
            <Link href="/login" className="h-11 inline-flex items-center justify-center rounded-lg border border-border px-5 font-medium">
              I already have an account
            </Link>
          </div>
        </section>

        <section className="mt-14 grid gap-4 sm:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-xl border border-border bg-surface p-5">
              <Icon className="size-5 text-accent" />
              <h2 className="mt-3 font-semibold">{title}</h2>
              <p className="mt-1 text-sm text-muted">{body}</p>
            </div>
          ))}
        </section>
      </main>
      <AppFooter />
    </div>
  );
}
