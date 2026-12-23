"use client";

import { LuChevronRight as ChevronRight } from "react-icons/lu";
import { useChannelsQuery } from "@/lib/query/channels";
import { useWorkspace } from "@/components/workspace/workspace-context";

export function GroupsLive() {
  const { data, isPending, isError } = useChannelsQuery();
  const { navigate } = useWorkspace();

  if (isPending) {
    return (
      <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton h-[74px]" />
        ))}
      </div>
    );
  }

  if (isError) {
    return <p className="text-sm text-danger">Could not load channels. Try again in a moment.</p>;
  }

  const groups = data ?? [];
  if (groups.length === 0) {
    return (
      <div className="grid place-items-center gap-2 rounded-xl border border-dashed border-border bg-surface p-10 text-center">
        <p className="font-serif text-lg font-medium">No channels yet</p>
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
          <button
            type="button"
            onClick={() => navigate(`/groups/${g.id}`)}
            className="group flex w-full items-center gap-3 rounded-xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent/60"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-serif text-lg font-medium leading-snug">{g.name}</span>
              <span className="mt-0.5 block truncate text-sm text-muted">{g.thesis_title || "Thesis title not set"}</span>
            </span>
            {g.unreadCount > 0 && (
              <span
                className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums text-accent"
                aria-label={`${g.unreadCount} unread`}
              >
                <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
                {g.unreadCount > 99 ? "99+" : g.unreadCount}
              </span>
            )}
            <ChevronRight className="size-4 shrink-0 text-muted" />
          </button>
        </li>
      ))}
    </ul>
  );
}
