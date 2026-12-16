import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LuChevronRight as ChevronRight, LuMessagesSquare as MessagesSquare } from "react-icons/lu";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export const metadata = { title: "Channels" };

export default async function GroupsPage() {
  await connection();
  const me = await getCurrentUser();
  if (!me) notFound();

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Channels</h1>
        <p className="text-sm text-muted">Thesis groups you can access.</p>
      </header>
      <Suspense fallback={<GroupsSkeleton />}>
        <GroupsList />
      </Suspense>
    </div>
  );
}

function GroupsSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="skeleton h-[74px]" />
      ))}
    </div>
  );
}

async function GroupsList() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("groups")
    .select("id, name, thesis_title")
    .order("created_at", { ascending: false });

  const groups = data ?? [];

  if (groups.length === 0) {
    return (
      <div className="grid place-items-center gap-3 rounded-xl border border-dashed border-border bg-surface p-10 text-center">
        <MessagesSquare className="size-10 text-muted" />
        <p className="font-medium">No channels yet</p>
        <p className="max-w-sm text-sm text-muted">
          Ask your adviser for an invite link, or submit a group request from the public request page.
        </p>
      </div>
    );
  }

  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {groups.map((g) => (
        <li key={g.id}>
          <Link
            href={`/groups/${g.id}`}
            prefetch={false}
            className="group flex items-center gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-accent"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-2 text-accent">
              <MessagesSquare className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{g.name}</span>
              <span className="block truncate text-sm text-muted">{g.thesis_title || "Thesis title not set"}</span>
            </span>
            <ChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
