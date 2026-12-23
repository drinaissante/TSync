"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuLoaderCircle as Loader2, LuShieldCheck as ShieldCheck } from "react-icons/lu";
import { updateProfileAction } from "@/app/(app)/profile/actions";
import { TIMEZONES } from "@/lib/booking/timezones";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { GroupsLive } from "@/components/groups/groups-live";
import { RequestsLive } from "@/components/requests/requests-live";
import { InvitesLive } from "@/components/invites/invites-live";
import { BookingsLoader } from "@/components/bookings/bookings-loader";
import { MyConsultations } from "@/components/bookings/my-consultations";
import { ConsultationDetail } from "@/components/bookings/consultation-detail";
import { ScheduleEditor } from "@/components/schedule/schedule-editor";
import { AdminDirectory } from "@/components/admin/admin-users";
import { FacultyRequestsAdmin } from "@/components/admin/faculty-requests";
import { DetailLoading, ListPageSkeleton, ScheduleLoading } from "@/components/ui/skeletons";
import { queryKeys } from "@/lib/query/keys";
import {
  useConsultationQuery,
  useJoinConsultationQuery,
  useProfileViewQuery,
  useScheduleQuery,
  type ProfileBundle,
} from "@/lib/query/workspace";
import { useScheduleRealtime } from "@/lib/realtime/workspace-realtime";
import { APP_VERSION, ROLE_LABEL, type AccountRole } from "@/lib/types";
import { useWorkspace, type WorkspaceUser } from "@/components/workspace/workspace-context";

export function ChannelsView() {
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-medium">Channels</h1>
        <p className="mt-1 text-sm text-muted">Thesis groups you can access.</p>
      </header>
      <GroupsLive />
    </div>
  );
}

export function DashboardScreen({ user }: { user: WorkspaceUser }) {
  if (user.role !== "faculty") {
    return (
      <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
        The dashboard is available to faculty accounts.
      </div>
    );
  }
  return <DashboardView profileId={user.id} />;
}

export function RequestsScreen({ user }: { user: WorkspaceUser }) {
  const canAdvise = user.role === "faculty" && (user.capabilities.includes("adviser") || user.capabilities.includes("co_adviser"));
  const canConsult = user.role === "faculty" && user.capabilities.includes("consultant");

  if (!canAdvise && !canConsult) {
    return (
      <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
        Requests are available once a superadmin approves an adviser, co-adviser, or consultant role for your faculty account.
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-medium">Requests</h1>
        <p className="mt-1 text-sm text-muted">
          {canAdvise && canConsult
            ? "Requests sent to you, plus the groups you asked to consult for."
            : canAdvise
              ? "Requests sent to you by students and consultants."
              : "Requests you have sent to advisers."}
        </p>
      </header>
      {canAdvise && (
        <section className="grid gap-3">
          {canConsult && <h2 className="text-sm font-medium text-muted">Inbox</h2>}
          <RequestsLive profileId={user.id} isFaculty />
        </section>
      )}
      {canConsult && (
        <section className="grid gap-3">
          {canAdvise && <h2 className="text-sm font-medium text-muted">Consultant requests</h2>}
          <RequestsLive profileId={user.id} isFaculty={false} />
        </section>
      )}
    </div>
  );
}

export function InvitesScreen({ user }: { user: WorkspaceUser }) {
  const canAdvise = user.role === "faculty" && (user.capabilities.includes("adviser") || user.capabilities.includes("co_adviser"));
  if (!canAdvise) {
    return <p className="text-sm text-muted">Invite links require an approved adviser or co-adviser role.</p>;
  }
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-medium">Invite links</h1>
        <p className="mt-1 text-sm text-muted">
          Links you created for your groups. Each expires after 7 days or when it reaches its use limit.
        </p>
      </header>
      <InvitesLive profileId={user.id} />
    </div>
  );
}

export function BookingsScreen({ user }: { user: WorkspaceUser }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <aside className="order-1 min-w-0 lg:order-2">
        <h2 className="mb-3 text-sm font-medium">Your consultations</h2>
        <MyConsultations profileId={user.id} />
      </aside>
      <section className="order-2 grid gap-4 min-w-0 lg:order-1">
        <header>
          <h1 className="text-2xl sm:text-3xl font-medium">Book a consultation</h1>
          <p className="mt-1 text-sm text-muted">Times are shown in your time zone. Hosts from your team appear first.</p>
        </header>
        <BookingsLoader profileId={user.id} />
      </section>
    </div>
  );
}

export function BookingDetailScreen({ id, user }: { id: string; user: WorkspaceUser }) {
  const q = useConsultationQuery(id);
  if (q.isPending) return <DetailLoading />;
  if (q.isError) return <p className="text-sm text-danger">Could not load this consultation.</p>;
  if (!q.data) {
    return (
      <div className="grid place-items-center gap-2 rounded-xl border border-dashed border-border p-10 text-center">
        <p className="font-serif text-lg font-medium">Consultation not found</p>
        <p className="text-sm text-muted">It may have been removed, or you do not have access.</p>
      </div>
    );
  }
  return <ConsultationDetail item={q.data} viewerId={user.id} viewerName={user.fullName} />;
}

export function JoinScreen({ code, user }: { code: string; user: WorkspaceUser }) {
  const q = useJoinConsultationQuery(code);
  if (q.isPending) return <DetailLoading />;
  if (q.isError) return <p className="text-sm text-danger">Could not load this join page.</p>;
  if (!q.data) {
    return (
      <div className="grid place-items-center gap-2 rounded-xl border border-dashed border-border p-10 text-center">
        <p className="font-serif text-lg font-medium">Join page not found</p>
        <p className="text-sm text-muted">This code is invalid or has been removed.</p>
      </div>
    );
  }
  return <ConsultationDetail item={q.data} viewerId={user.id} viewerName={user.fullName} isInternalPage />;
}

export function ScheduleScreen({ user }: { user: WorkspaceUser }) {
  if (user.role !== "faculty" || user.capabilities.length === 0) {
    return (
      <p className="text-sm text-muted">
        Scheduling is available once a superadmin approves an adviser, co-adviser, or consultant role for your faculty account.
      </p>
    );
  }
  return <ScheduleContent user={user} />;
}

function ScheduleContent({ user }: { user: WorkspaceUser }) {
  const q = useScheduleQuery(user.id);
  useScheduleRealtime(user.id);

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-medium">Schedule</h1>
        <p className="mt-1 text-sm text-muted">Set the weekly times students can book. Busy blocks take time out of them.</p>
      </header>
      {q.isPending ? (
        <ScheduleLoading />
      ) : q.isError ? (
        <p className="text-sm text-danger">Could not load your schedule. Check your connection and try again.</p>
      ) : (
        <ScheduleEditor userId={user.id} schedule={q.data} />
      )}
    </div>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export function ProfileScreen({ user }: { user: WorkspaceUser }) {
  const q = useProfileViewQuery(user.id, user.role);
  const { setDisplayName } = useWorkspace();
  const badge = q.data?.badge ?? (user.role === "advisee" ? null : ROLE_LABEL[user.role]);

  return (
    <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
      <section className="grid content-start gap-4 rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-surface-2 font-serif text-lg font-medium">
            {initials(user.fullName)}
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-medium">{user.fullName}</h1>
            <p className="truncate text-sm text-muted">{ROLE_LABEL[user.role]}</p>
          </div>
        </div>
        {q.isPending ? (
          <div className="skeleton h-6 w-20 rounded-full" aria-hidden="true" />
        ) : badge ? (
          <span className="inline-flex w-fit items-center gap-2 text-sm font-medium">
            <span className="size-1.5 rounded-full bg-accent" /> {badge}
          </span>
        ) : null}
        <dl className="grid gap-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Account role</dt>
            <dd>{ROLE_LABEL[user.role]}</dd>
          </div>
          {user.isSuperadmin && (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Access</dt>
              <dd className="flex items-center gap-1">
                <ShieldCheck className="size-4" /> Superadmin
              </dd>
            </div>
          )}
        </dl>
      </section>

      <div className="grid gap-4">
        {q.isPending ? (
          <div className="skeleton h-64 rounded-xl" aria-hidden="true" />
        ) : q.isError ? (
          <p className="text-sm text-danger">Could not load your profile.</p>
        ) : (
          <>
            <ProfileDetailsCard
              profileId={user.id}
              initial={q.data}
              onSaved={(profile, warning) => {
                setDisplayName(profile.fullName);
                if (warning) toast.warning(warning);
                else toast.success("Profile updated.");
              }}
            />
            {q.data.thesisGroups.length === 0 && q.data.staffGroups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
                You are not in a thesis group yet. Ask your adviser for an invite link.
              </div>
            ) : (
              <>
                {q.data.thesisGroups.map((g) => (
                  <section key={g.id} className="grid gap-4 rounded-xl border border-border bg-surface p-5">
                    <div>
                      <p className="text-sm text-muted">Thesis group</p>
                      <h2 className="mt-1 text-xl sm:text-2xl font-medium break-words">{g.name}</h2>
                      <p className="mt-1 text-sm text-muted">{g.thesisTitle || "Thesis title not set yet"}</p>
                    </div>
                    <h3 className="text-sm font-medium text-muted">Members</h3>
                    <ul className="grid gap-2">
                      {g.teammates.map((t, i) => (
                        <li key={i} className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate">{t.name}</span>
                          <span className="shrink-0 text-xs text-muted">{t.subRole === "leader" ? "Leader" : "Member"}</span>
                        </li>
                      ))}
                    </ul>
                    <ProfileOpenChannel groupId={g.id} />
                  </section>
                ))}
                {q.data.staffGroups.length > 0 && (
                  <section className="grid gap-3 rounded-xl border border-border bg-surface p-5">
                    <h2 className="text-sm font-medium">Groups you supervise</h2>
                    <ul className="grid gap-2">
                      {q.data.staffGroups.map((g) => (
                        <li key={g.id}>
                          <ProfileOpenChannel groupId={g.id} label={g.name} sub={g.thesis_title || "No title yet"} />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const PROFILE_FIELD_CLS =
  "h-11 sm:h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring";

function ProfileDetailsCard({
  profileId,
  initial,
  onSaved,
}: {
  profileId: string;
  initial: ProfileBundle;
  onSaved: (profile: { fullName: string; timezone: string; bufferMin: number }, warning?: string) => void;
}) {
  const qc = useQueryClient();
  const key = queryKeys.profile(profileId);
  const [fullName, setFullName] = useState(initial.fullName);
  const [timezone, setTimezone] = useState(initial.timezone);
  const [buffer, setBuffer] = useState(String(initial.bufferMin));

  const zones = useMemo(
    () => (TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES]),
    [timezone],
  );

  const mutation = useMutation({
    mutationFn: async (vars: { fullName: string; timezone: string; bufferMin: number }) => {
      const res = await updateProfileAction(vars);
      if (!res.ok) throw new Error(res.error);
      return res;
    },
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ProfileBundle>(key);
      if (previous) {
        qc.setQueryData<ProfileBundle>(key, {
          ...previous,
          fullName: vars.fullName,
          timezone: vars.timezone,
          bufferMin: vars.bufferMin,
        });
      }
      return { previous };
    },
    onError: (error, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      toast.error(error instanceof Error ? error.message : "Could not save your profile.");
    },
    onSuccess: (res) => {
      qc.setQueryData<ProfileBundle>(key, (prev) => (prev ? { ...prev, ...res.profile } : prev));
      onSaved(res.profile, res.warning);
    },
    onSettled: () => {},
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mutation.isPending) return;
    const name = fullName.trim();
    if (!name) {
      toast.error("Enter your name.");
      return;
    }
    const buf = Number(buffer);
    if (!Number.isFinite(buf) || buf < 0 || buf > 60) {
      toast.error("Buffer must be between 0 and 60 minutes.");
      return;
    }
    mutation.mutate({ fullName: name, timezone, bufferMin: Math.round(buf) });
  }

  return (
    <section aria-label="Profile details" className="grid gap-4 rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">Your details</h2>
        <p className="text-xs text-muted">Role changes are handled by a superadmin.</p>
      </div>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm sm:col-span-2">
          <span className="font-medium">Display name</span>
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            maxLength={120}
            autoComplete="name"
            required
            className={PROFILE_FIELD_CLS}
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Time zone</span>
          <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className={PROFILE_FIELD_CLS}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Buffer between consultations (minutes)</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={60}
            value={buffer}
            onChange={(e) => setBuffer(e.target.value)}
            className={PROFILE_FIELD_CLS}
          />
        </label>
        <p className="text-xs text-muted sm:col-span-2">
          Saving a different time zone sets it manually. The schedule page can switch it back to browser detection.
          The buffer is applied when students book you.
        </p>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={mutation.isPending}
            className="inline-flex h-11 sm:h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-60"
          >
            {mutation.isPending && <Loader2 className="size-4 animate-spin" />} Save profile
          </button>
        </div>
      </form>
    </section>
  );
}

function ProfileOpenChannel({ groupId, label, sub }: { groupId: string; label?: string; sub?: string }) {
  const { navigate } = useWorkspace();
  if (label) {
    return (
      <button
        type="button"
        onClick={() => navigate(`/groups/${groupId}`)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2 transition-colors"
      >
        <span className="truncate">{label}</span>
        <span className="truncate text-xs text-muted">{sub}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => navigate(`/groups/${groupId}`)}
      className="inline-flex h-11 sm:h-10 w-fit items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg"
    >
      Open channel
    </button>
  );
}

export function AdminScreen({ user }: { user: WorkspaceUser }) {
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-medium">Admin</h1>
        <p className="mt-1 text-sm text-muted">
          Change an account type here. Remove the user from their groups first. Faculty roles are approved from Role requests.
        </p>
      </header>
      <AdminDirectory currentUserId={user.id} isSuperadmin={user.isSuperadmin} />
    </div>
  );
}

export function AdminRequestsScreen({ user }: { user: WorkspaceUser }) {
  if (!user.isSuperadmin) {
    return (
      <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
        This page is only available to superadmins.
      </p>
    );
  }
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-medium">Role requests</h1>
        <p className="mt-1 text-sm text-muted">
          Approve or reject faculty requests for Adviser, Co-adviser, and Consultant roles. Approved roles take effect immediately.
        </p>
      </header>
      <FacultyRequestsAdmin />
    </div>
  );
}

const GUIDE: Record<AccountRole, { title: string; steps: string[] }> = {
  faculty: {
    title: "For faculty",
    steps: [
      "Your account starts as Faculty. On the Dashboard, request Adviser, Co-adviser, or Consultant roles; a superadmin reviews each request.",
      "Once approved, your role unlocks the matching tools: advising lets you approve group requests and create invite links; consulting lets you request groups by code and be booked for consultations.",
      "Review the pinned paper in a group channel and open it so the view receipt is recorded. Status shows Unreviewed or Viewed.",
      "Set your weekly availability and scan your timetable on Schedule. Busy time blocks bookings automatically.",
      "Use the Dashboard to see active groups, consultations this week, and the updated-papers queue. Switch Accepting requests off if you are not taking new groups.",
    ],
  },
  advisee: {
    title: "For students",
    steps: [
      "Open the invite link from your adviser. Sign up or sign in, and you'll land in your group channel.",
      "Check your role badge on Profile: Leader or Member.",
      "Leaders can publish paper versions and invite members. Members can also publish versions and submit for review.",
      "Book a consultation from Bookings. Pick a host from your team, a free slot, and a face-to-face room or an online meeting.",
      "Use the notes area on each consultation to record agendas and outcomes.",
    ],
  },
};

export function GuideScreen({ user }: { user: WorkspaceUser }) {
  const guide = GUIDE[user.role];
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <header>
        <p className="text-sm text-muted">Thesis guide</p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-medium">{guide.title}</h1>
        <p className="mt-1 text-sm text-muted">Showing the guide for {ROLE_LABEL[user.role]} accounts.</p>
      </header>
      <ol className="grid gap-2">
        {guide.steps.map((s, i) => (
          <li key={i} className="flex gap-4 rounded-xl border border-border bg-surface p-4 text-sm">
            <span className="shrink-0 pt-0.5 font-mono text-xs text-accent">{String(i + 1).padStart(2, "0")}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

type Block = { kind: "h2" | "h3" | "p" | "li"; text: string };

function parseChangelog(markdown: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of markdown.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim() || line.startsWith("# ")) continue;
    if (line.startsWith("## ")) blocks.push({ kind: "h2", text: line.slice(3) });
    else if (line.startsWith("### ")) blocks.push({ kind: "h3", text: line.slice(4) });
    else if (line.startsWith("- ")) blocks.push({ kind: "li", text: line.slice(2) });
    else blocks.push({ kind: "p", text: line });
  }
  return blocks;
}

export function ChangelogScreen() {
  const { data, isPending, isError } = useQuery({
    queryKey: queryKeys.changelog,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await fetch("/api/changelog");
      if (!res.ok) throw new Error("Could not load changelog.");
      return res.text();
    },
  });
  const blocks = data ? parseChangelog(data) : [];

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <header>
        <h1 className="text-2xl sm:text-3xl font-medium">Changelog</h1>
        <p className="mt-1 text-sm text-muted">
          Current version <span className="font-mono">v{APP_VERSION}</span>
        </p>
      </header>
      {isPending ? (
        <ListPageSkeleton rows={3} />
      ) : isError ? (
        <p className="text-sm text-danger">Could not load the changelog.</p>
      ) : (
        <article className="grid gap-2">
          {blocks.map((b, i) => {
            if (b.kind === "h2") return <h2 key={i} className="mt-5 border-t border-border pt-4 font-serif text-xl font-medium">{b.text}</h2>;
            if (b.kind === "h3") return <h3 key={i} className="mt-2 text-sm font-medium text-muted">{b.text}</h3>;
            if (b.kind === "li") return <p key={i} className="flex gap-2.5 text-sm"><span className="mt-2 size-1 shrink-0 rounded-full bg-muted" /><span>{b.text}</span></p>;
            return <p key={i} className="text-sm leading-relaxed text-muted">{b.text}</p>;
          })}
        </article>
      )}
    </div>
  );
}

export function NotFoundScreen() {
  const { navigate } = useWorkspace();
  return (
    <div className="grid place-items-center gap-2 rounded-xl border border-dashed border-border p-12 text-center">
      <p className="text-sm text-muted">404</p>
      <h1 className="text-xl font-medium">Page not found</h1>
      <button type="button" onClick={() => navigate("/dashboard")} className="mt-2 text-sm font-medium text-accent underline underline-offset-2">
        Back to dashboard
      </button>
    </div>
  );
}
