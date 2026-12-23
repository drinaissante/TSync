"use client";

import { memo, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LuFolderOpen as FolderOpen } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { LocalTime } from "@/components/ui/local-time";
import { queryKeys } from "@/lib/query/keys";
import { useRealtimeHandlers, type RealtimeHandler } from "@/lib/realtime/subscribe";
import { AcceptingToggle } from "@/components/dashboard/accepting-toggle";
import { RoleRequestsCard } from "@/components/dashboard/role-requests";
import { useWorkspace } from "@/components/workspace/workspace-context";

const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

type QueueItem = {
  groupId: string;
  groupName: string;
  versionNo: number;
  submittedAt: string;
  changeSummary: string | null;
  viewerName: string | null;
  firstView: string | null;
};

type Stats = {
  activeGroups: number;
  consultationsThisWeek: number;
  turnaroundHours: number | null;
  pendingUnreviewed: number;
  queue: QueueItem[];
};

export function DashboardView({ profileId }: { profileId: string }) {
  const qc = useQueryClient();
  const statsKey = useMemo(() => queryKeys.dashboard(profileId), [profileId]);
  const { data, isError } = useQuery({
    queryKey: statsKey,
    // Refreshed at most every 3 minutes, and reused when switching tabs.
    staleTime: 3 * 60 * 1000,
    queryFn: async (): Promise<Stats> => {
      const supabase = createClient();
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      const { data, error } = await supabase.rpc("adviser_dashboard_stats", { p_tz: tz });
      if (error) throw error;
      return data as Stats;
    },
  });

  // Aggregate metrics are out of scope for field-level cache patching; debounce a single query refresh.
  const handlers = useMemo<RealtimeHandler[]>(
    () => [
      { table: "consultations", filter: `host_id=eq.${profileId}`, onRow: () => qc.invalidateQueries({ queryKey: statsKey }) },
      { table: "paper_versions", onRow: () => qc.invalidateQueries({ queryKey: statsKey }) },
      { table: "paper_views", event: "INSERT", onRow: () => qc.invalidateQueries({ queryKey: statsKey }) },
    ],
    [profileId, qc, statsKey],
  );
  useRealtimeHandlers(`dashboard:${profileId}`, handlers);

  return (
    <div className="grid gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted">Faculty dashboard</p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-medium">This week</h1>
        </div>
        <AcceptingToggle profileId={profileId} />
      </header>

      <RoleRequestsCard profileId={profileId} />

      {isError && (
        <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
          Could not load dashboard metrics. Reload the page to try again.
        </p>
      )}

      <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {!data ? (
          Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-32" />)
        ) : (
          <>
            <MetricCard label="Pending unreviewed" value={String(data.pendingUnreviewed)} tone={data.pendingUnreviewed > 0 ? "warning" : "default"} hint="Latest submitted versions no adviser has opened" />
            <MetricCard
              label="Avg. review turnaround"
              value={data.turnaroundHours === null ? "—" : formatHours(data.turnaroundHours)}
              hint={data.turnaroundHours === null ? "Shown after the first adviser view" : "From submission to first view"}
            />
            <MetricCard label="Active groups" value={String(data.activeGroups)} hint="Groups you advise or co-advise" />
            <MetricCard label="Consultations this week" value={String(data.consultationsThisWeek)} hint="Booked with you this calendar week" />
          </>
        )}
      </section>

      <section aria-label="Updated papers" className="rounded-xl border border-border bg-surface">
        <header className="flex items-baseline gap-2 border-b border-border px-4 py-3">
          <h2 className="text-sm font-medium">Updated papers</h2>
          <span className="text-xs text-muted">submitted in the last 14 days</span>
        </header>
        {!data ? (
          <div className="grid gap-2 p-4">
            <div className="skeleton h-12" />
            <div className="skeleton h-12" />
          </div>
        ) : data.queue.length === 0 ? (
          <div className="grid place-items-center gap-2 p-10 text-center text-sm text-muted">
            <FolderOpen className="size-6 text-muted" />
            <p>No submitted papers in the last 14 days.</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {data.queue.map((q) => (
              <QueueRow key={`${q.groupId}-${q.versionNo}`} item={q} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const MetricCard = memo(function MetricCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "warning";
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-3 font-serif text-3xl sm:text-4xl leading-none tabular-nums ${tone === "warning" ? "text-warning" : ""}`}>{value}</p>
      {hint && <p className="mt-3 text-xs text-muted">{hint}</p>}
    </div>
  );
});

const QueueRow = memo(function QueueRow({ item }: { item: QueueItem }) {
  const { navigate } = useWorkspace();
  const viewed = !!item.firstView;
  return (
    <li className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="truncate font-medium">{item.groupName}</p>
        <p className="text-xs text-muted">
          <span className="font-mono">v{item.versionNo}</span> · submitted <LocalTime value={item.submittedAt} options={STAMP} />
        </p>
        {item.changeSummary && (
          <p className="mt-1 break-words text-sm text-fg line-clamp-2">{item.changeSummary}</p>
        )}
        <p className={`mt-1.5 flex items-center gap-1.5 text-xs font-medium ${viewed ? "text-success" : "text-warning"}`}>
          <span className="size-1.5 rounded-full bg-current" />
          {viewed ? (
            <>
              Viewed by {item.viewerName ?? "adviser"} · <LocalTime value={item.firstView as string} options={STAMP} />
            </>
          ) : (
            "Unreviewed"
          )}
        </p>
      </div>
      <button
        type="button"
        onClick={() => navigate(`/groups/${item.groupId}`)}
        className="inline-flex h-11 sm:h-9 shrink-0 items-center justify-center rounded-lg border border-border px-3 text-sm font-medium hover:bg-surface-2 transition-colors"
      >
        Open channel
      </button>
    </li>
  );
});

function formatHours(h: number) {
  if (h < 48) return `${h} h`;
  return `${(h / 24).toFixed(1)} d`;
}
