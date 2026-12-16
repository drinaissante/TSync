"use client";

import Link from "next/link";
import { memo, type ReactNode, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRealtimeSubscriptions, type RealtimeSpec } from "@/lib/realtime/use-realtime";
import { LuActivity as Activity, LuCalendarDays as CalendarDays, LuClock as Clock, LuEye as Eye, LuEyeOff as EyeOff, LuFolderOpen as FolderOpen, LuUsers as Users } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { LocalTime } from "@/components/ui/local-time";

const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

type QueueItem = {
  groupId: string;
  groupName: string;
  versionNo: number;
  submittedAt: string;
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

const STATS_KEY = ["adviser-dashboard"] as const;

export function DashboardView({ profileId, name, toggle }: { profileId: string; name: string; toggle: ReactNode }) {
  const qc = useQueryClient();
  const { data, isError } = useQuery({
    queryKey: STATS_KEY,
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

  // Live metrics: refreshes when your bookings, papers, or view receipts change.
  const specs = useMemo<RealtimeSpec[]>(
    () => [
      { table: "consultations", filter: `host_id=eq.${profileId}` },
      { table: "paper_versions" },
      { table: "paper_views", event: "INSERT" },
    ],
    [profileId],
  );
  useRealtimeSubscriptions("dashboard", specs, () => qc.invalidateQueries({ queryKey: STATS_KEY }), 500);

  return (
    <div className="grid gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Dashboard</p>
          <h1 className="text-2xl font-semibold tracking-tight">Welcome, {name}</h1>
        </div>
        {toggle}
      </header>

      {isError && (
        <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
          Could not load dashboard metrics. Reload the page to try again.
        </p>
      )}

      <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {!data ? (
          Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-28" />)
        ) : (
          <>
            <MetricCard icon={Users} label="Active groups" value={String(data.activeGroups)} />
            <MetricCard icon={CalendarDays} label="Consultations this week" value={String(data.consultationsThisWeek)} />
            <MetricCard
              icon={Clock}
              label="Avg. review turnaround"
              value={data.turnaroundHours === null ? "—" : formatHours(data.turnaroundHours)}
              hint={data.turnaroundHours === null ? "Shown after the first adviser view" : "From submission to first view"}
            />
            <MetricCard
              icon={EyeOff}
              label="Pending unreviewed"
              value={String(data.pendingUnreviewed)}
              tone={data.pendingUnreviewed > 0 ? "warning" : "default"}
            />
          </>
        )}
      </section>

      <section aria-label="Updated papers" className="rounded-xl border border-border bg-surface">
        <header className="flex items-center gap-2 border-b border-border px-4 py-3">
          <Activity className="size-4" />
          <h2 className="text-sm font-semibold">Updated papers</h2>
          <span className="text-xs text-muted">· submitted in the last 14 days</span>
        </header>
        {!data ? (
          <div className="grid gap-2 p-4">
            <div className="skeleton h-12" />
            <div className="skeleton h-12" />
          </div>
        ) : data.queue.length === 0 ? (
          <div className="grid place-items-center gap-2 p-10 text-center text-sm text-muted">
            <FolderOpen className="size-8" />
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
  icon: Icon,
  label,
  value,
  hint,
  tone = "default",
}: {
  icon: typeof Users;
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "warning";
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex items-center justify-between text-muted">
        <span className="text-xs">{label}</span>
        <Icon className="size-4" />
      </div>
      <p className={`mt-2 text-2xl font-semibold tracking-tight ${tone === "warning" ? "text-warning" : ""}`}>{value}</p>
      {hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}
    </div>
  );
});

const QueueRow = memo(function QueueRow({ item }: { item: QueueItem }) {
  const viewed = !!item.firstView;
  return (
    <li className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="truncate font-medium">{item.groupName}</p>
        <p className="text-xs text-muted">
          Version {item.versionNo} · submitted <LocalTime value={item.submittedAt} options={STAMP} />
        </p>
        <span
          className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
            viewed ? "bg-success/15 text-success" : "bg-warning/15 text-warning"
          }`}
        >
          {viewed ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
          {viewed ? (
            <>
              Viewed by {item.viewerName ?? "adviser"} · <LocalTime value={item.firstView as string} options={STAMP} />
            </>
          ) : (
            "Unreviewed"
          )}
        </span>
      </div>
      <Link
        href={`/groups/${item.groupId}`}
        className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg"
      >
        Open channel
      </Link>
    </li>
  );
});

function formatHours(h: number) {
  if (h < 48) return `${h} h`;
  return `${(h / 24).toFixed(1)} d`;
}
