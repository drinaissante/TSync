"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  LuEllipsisVertical as MoreVertical,
  LuLogOut as LogOut,
  LuPanelLeftClose,
  LuPanelLeftOpen,
  LuX as X,
} from "react-icons/lu";
import { navForRole, type NavItem } from "@/lib/nav";
import { ROLE_LABEL, APP_VERSION } from "@/lib/types";
import { THEMES } from "@/lib/theme";
import { MOTION_OPTIONS } from "@/lib/motion";
import { useMotion, useTheme } from "@/components/providers";
import { signOutAction } from "@/app/(auth)/actions";
import { WorkspaceContext, type WorkspaceUser } from "@/components/workspace/workspace-context";
import { ChannelView } from "@/components/workspace/channel-view";
import {
  AdminRequestsScreen,
  AdminScreen,
  BookingDetailScreen,
  BookingsScreen,
  ChangelogScreen,
  ChannelsView,
  DashboardScreen,
  GuideScreen,
  InvitesScreen,
  JoinScreen,
  NotFoundScreen,
  ProfileScreen,
  RequestsScreen,
  ScheduleScreen,
} from "@/components/workspace/views";
import { prefetchChannel, useChannelsQuery, type ChannelSummary } from "@/lib/query/channels";
import { CommandPalette } from "@/components/workspace/command-palette";
import { queryKeys } from "@/lib/query/keys";
import { useRealtimeHandlers, type RealtimeHandler } from "@/lib/realtime/subscribe";
import { createClient } from "@/lib/supabase/client";

const PRIMARY_SLOTS = 3;
const SIDEBAR_STORAGE_KEY = "tsync-sidebar-collapsed";

type Parsed = { view: string; param?: string };

function parsePath(path: string): Parsed {
  const clean = path.split("?")[0].replace(/\/+$/, "") || "/";
  if (clean === "/dashboard") return { view: "dashboard" };
  if (clean === "/groups") return { view: "channels" };
  if (clean.startsWith("/groups/")) return { view: "channel", param: decodeURIComponent(clean.slice("/groups/".length)) };
  if (clean === "/schedule") return { view: "schedule" };
  if (clean === "/bookings") return { view: "bookings" };
  if (clean.startsWith("/bookings/")) return { view: "booking", param: decodeURIComponent(clean.slice("/bookings/".length)) };
  if (clean.startsWith("/join/")) return { view: "join", param: decodeURIComponent(clean.slice("/join/".length)) };
  if (clean === "/requests") return { view: "requests" };
  if (clean === "/invites") return { view: "invites" };
  if (clean === "/profile") return { view: "profile" };
  if (clean === "/admin/requests") return { view: "admin-requests" };
  if (clean === "/admin") return { view: "admin" };
  if (clean === "/guide") return { view: "guide" };
  if (clean === "/changelog") return { view: "changelog" };
  return { view: "not-found" };
}

export function WorkspaceShell({ user }: { user: WorkspaceUser }) {
  const initial = usePathname();
  const [path, setPath] = useState(() => initial || "/dashboard");
  const [collapsed, setCollapsed] = useState(false);
  const [fullName, setFullName] = useState(user.fullName);
  const currentUser = useMemo<WorkspaceUser>(() => ({ ...user, fullName }), [user, fullName]);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname + window.location.search);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    // Restore the sidebar rail preference after mount (keeps SSR markup identical).
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1") setCollapsed(true);
    } catch {
      // Storage unavailable; stay expanded.
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore persistence failures.
      }
      return next;
    });
  }, []);

  const navigate = useCallback((next: string, opts?: { replace?: boolean }) => {
    if (opts?.replace) window.history.replaceState(null, "", next);
    else window.history.pushState(null, "", next);
    setPath(next);
    window.scrollTo(0, 0);
  }, []);

  const nav = useMemo(
    () => ({ path, navigate, setDisplayName: setFullName }),
    [path, navigate],
  );
  const parsed = useMemo(() => parsePath(path), [path]);

  useChannelsListRealtime(user.id);

  return (
    <WorkspaceContext.Provider value={nav}>
      <div className="min-h-dvh flex flex-col">
        <div className="flex flex-1">
          <aside
            aria-label="Sidebar"
            className={`sidebar-shell hidden md:flex print:hidden shrink-0 flex-col gap-1 overflow-x-hidden border-r border-border bg-surface py-5 sticky top-0 h-dvh ${
              collapsed ? "w-14 px-2" : "w-60 px-4"
            }`}
          >
            <div className={`flex items-center gap-2 ${collapsed ? "justify-center" : "justify-between"}`}>
              <Link
                href="/"
                prefetch={false}
                tabIndex={collapsed ? -1 : undefined}
                aria-hidden={collapsed || undefined}
                className={`flex min-w-0 items-baseline gap-2 overflow-hidden whitespace-nowrap text-left transition-opacity duration-150 ${
                  collapsed ? "pointer-events-none w-0 opacity-0" : "opacity-100"
                }`}
              >
                <span className="font-serif text-xl font-medium tracking-tight">TSync</span>
                <span className="text-[11px] text-muted">Thesis workspace</span>
              </Link>
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!collapsed}
                title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
              >
                {collapsed ? <LuPanelLeftOpen className="size-4" /> : <LuPanelLeftClose className="size-4" />}
              </button>
            </div>

            <nav aria-label="Primary" className="mt-7 flex flex-col gap-0.5">
              {navForRole(user.role, user.isSuperadmin, user.capabilities).map((item) => (
                <NavButton key={item.href} item={item} path={path} onNavigate={navigate} collapsed={collapsed} />
              ))}
            </nav>

            <div
              aria-hidden={collapsed || undefined}
              inert={collapsed || undefined}
              className={`mt-6 flex min-h-0 flex-1 flex-col overflow-hidden transition-opacity duration-150 ${
                collapsed ? "pointer-events-none opacity-0" : "opacity-100"
              }`}
            >
              <div className="min-h-0 flex-1 overflow-y-auto">
                <SidebarChannels path={path} onNavigate={navigate} />
              </div>
              <div className="mt-3 grid shrink-0 gap-3">
                <ThemePicker />
                <MotionPicker />
              </div>
            </div>
          </aside>

          <div className="flex-1 min-w-0 flex flex-col">
            <header className="sticky top-0 z-30 print:hidden flex items-center justify-between gap-2 sm:gap-3 border-b border-border bg-surface/90 backdrop-blur px-4 h-14">
              <div className="md:hidden min-w-0">
                <Link href="/" prefetch={false} className="inline-flex h-11 items-center font-serif text-xl font-medium tracking-tight">
                  TSync
                </Link>
              </div>
              <div className="hidden md:block text-xs text-muted">Signed in as</div>
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <div className="min-w-0 text-right">
                  <p className="text-sm font-medium truncate max-w-32 sm:max-w-40">{currentUser.fullName}</p>
                  <p className="text-xs text-muted truncate">{ROLE_LABEL[user.role]}</p>
                </div>
                <form action={signOutAction}>
                  <button
                    className="grid place-items-center size-11 md:size-9 rounded-lg border border-border hover:bg-surface-2 transition-colors"
                    aria-label="Sign out"
                    title="Sign out"
                  >
                    <LogOut className="size-4" />
                  </button>
                </form>
              </div>
            </header>

            <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-7 pb-28 md:pb-12 print:max-w-none print:p-0">
              <div key={`${parsed.view}:${parsed.param ?? ""}`} className="view-enter">
                <WorkspaceView parsed={parsed} user={currentUser} />
              </div>
            </main>

            <footer className="border-t border-border bg-surface mt-auto print:hidden">
              <div className="mx-auto max-w-6xl px-4 py-3 pb-24 md:pb-3 flex flex-col gap-1 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
                <p>
                  © <span suppressHydrationWarning>{new Date().getFullYear()}</span> TSync · <span className="font-mono">v{APP_VERSION}</span> ·{" "}
                  <button type="button" onClick={() => navigate("/changelog")} className="underline underline-offset-2 hover:text-fg">
                    Changelog
                  </button>
                </p>
                <p>Timetable scanning sends the file to Google Gemini. Meeting codes are generated only when you choose it.</p>
              </div>
            </footer>
          </div>
        </div>

        <MobileDock path={path} user={currentUser} onNavigate={navigate} />
        <CommandPalette user={currentUser} />
      </div>
    </WorkspaceContext.Provider>
  );
}

function WorkspaceView({ parsed, user }: { parsed: Parsed; user: WorkspaceUser }) {
  switch (parsed.view) {
    case "dashboard":
      return <DashboardScreen user={user} />;
    case "channels":
      return <ChannelsView />;
    case "channel":
      return parsed.param ? <ChannelView channelId={parsed.param} user={user} /> : <NotFoundScreen />;
    case "schedule":
      return <ScheduleScreen user={user} />;
    case "bookings":
      return <BookingsScreen user={user} />;
    case "booking":
      return parsed.param ? <BookingDetailScreen id={parsed.param} user={user} /> : <NotFoundScreen />;
    case "join":
      return parsed.param ? <JoinScreen code={parsed.param} user={user} /> : <NotFoundScreen />;
    case "requests":
      return <RequestsScreen user={user} />;
    case "invites":
      return <InvitesScreen user={user} />;
    case "profile":
      return <ProfileScreen user={user} />;
    case "admin":
      return <AdminScreen user={user} />;
    case "admin-requests":
      return <AdminRequestsScreen user={user} />;
    case "guide":
      return <GuideScreen user={user} />;
    case "changelog":
      return <ChangelogScreen />;
    default:
      return <NotFoundScreen />;
  }
}

function NavButton({
  item,
  path,
  onNavigate,
  collapsed,
}: {
  item: NavItem;
  path: string;
  onNavigate: (path: string) => void;
  collapsed: boolean;
}) {
  const active = path === item.href || path.startsWith(item.href + "/");
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={() => onNavigate(item.href)}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      className={`flex h-9 w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 text-left text-sm ${
        active ? "bg-surface-2 font-medium text-fg" : "text-muted hover:bg-surface-2 hover:text-fg"
      }`}
    >
      <Icon className={`size-4 shrink-0 ${active ? "text-accent" : ""}`} />
      <span
        aria-hidden={collapsed || undefined}
        className={`transition-opacity duration-150 ${collapsed ? "opacity-0" : "opacity-100"}`}
      >
        {item.label}
      </span>
    </button>
  );
}

function SidebarChannels({ path, onNavigate }: { path: string; onNavigate: (path: string) => void }) {
  const qc = useQueryClient();
  const { data, isPending } = useChannelsQuery();

  return (
    <div className="grid gap-1">
      <p className="px-2.5 text-xs font-medium text-muted">Channels</p>
      {isPending ? (
        <div className="grid gap-1" aria-hidden="true">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="skeleton h-8" />
          ))}
        </div>
      ) : (data ?? []).length === 0 ? (
        <p className="px-2.5 py-1 text-xs text-muted">No channels yet.</p>
      ) : (
        <ul className="grid gap-0.5">
          {(data ?? []).map((c) => {
            const href = `/groups/${c.id}`;
            const active = path === href;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onNavigate(href)}
                  onMouseEnter={() => prefetchChannel(qc, c.id)}
                  onFocus={() => prefetchChannel(qc, c.id)}
                  onTouchStart={() => prefetchChannel(qc, c.id)}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left text-sm transition-colors ${
                    active ? "bg-surface-2 font-medium text-fg" : "text-muted hover:bg-surface-2 hover:text-fg"
                  }`}
                >
                  <span className="min-w-0 truncate">{c.name}</span>
                  {c.unreadCount > 0 && (
                    <span
                      className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums text-accent"
                      aria-label={`${c.unreadCount} unread`}
                    >
                      <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
                      {c.unreadCount > 99 ? "99+" : c.unreadCount}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function MobileDock({
  path,
  user,
  onNavigate,
}: {
  path: string;
  user: WorkspaceUser;
  onNavigate: (path: string) => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [shownPath, setShownPath] = useState(path);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const items = useMemo(
    () => navForRole(user.role, user.isSuperadmin, user.capabilities),
    [user.role, user.capabilities, user.isSuperadmin],
  );
  const primary = items.slice(0, PRIMARY_SLOTS);
  const overflow = items.slice(PRIMARY_SLOTS);
  const { data: channels } = useChannelsQuery();

  if (shownPath !== path) {
    setShownPath(path);
    setMoreOpen(false);
  }

  useEffect(() => {
    if (!moreOpen) return;
    const previousOverflow = document.body.style.overflow;
    const trigger = moreButtonRef.current;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        return;
      }
      if (e.key !== "Tab" || !sheetRef.current) return;
      const focusable = sheetRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), [href], select, input");
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      trigger?.focus();
    };
  }, [moreOpen]);

  return (
    <>
      <nav
        aria-label="Mobile navigation"
        className="md:hidden print:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="grid grid-cols-4">
          {primary.map((item) => {
            const active = path === item.href || path.startsWith(item.href + "/");
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <button
                  type="button"
                  onClick={() => onNavigate(item.href)}
                  aria-current={active ? "page" : undefined}
                  className={`flex w-full flex-col items-center gap-1 py-2.5 text-[11px] ${active ? "text-fg font-medium" : "text-muted"}`}
                >
                  <Icon className={`size-5 ${active ? "text-accent" : ""}`} />
                  {item.label}
                </button>
              </li>
            );
          })}
          <li>
            <button
              ref={moreButtonRef}
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              className="w-full flex flex-col items-center gap-1 py-2.5 text-[11px] text-muted"
            >
              <MoreVertical className="size-5" />
              More
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen && (
        <div className="md:hidden print:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="More">
          <button className="absolute inset-0 bg-black/40" aria-label="Close" onClick={() => setMoreOpen(false)} />
          <div
            ref={sheetRef}
            className="sheet-enter absolute inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl"
          >
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-serif text-lg">More</h2>
              <button ref={closeButtonRef} className="size-11 grid place-items-center rounded-lg hover:bg-surface-2" onClick={() => setMoreOpen(false)} aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            <ul className="grid gap-1.5">
              {overflow.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <button
                      type="button"
                      onClick={() => onNavigate(item.href)}
                      className="flex h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm hover:bg-surface-2"
                    >
                      <Icon className="size-5 text-muted" />
                      {item.label}
                    </button>
                  </li>
                );
              })}
            </ul>
            {(channels ?? []).length > 0 && (
              <div className="mt-3 border-t border-border pt-3">
                <p className="px-2.5 text-xs font-medium text-muted">Channels</p>
                <ul className="mt-1 grid gap-1.5">
                  {(channels ?? []).map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/groups/${c.id}`)}
                        className="flex h-11 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left text-sm hover:bg-surface-2"
                      >
                        <span className="min-w-0 truncate">{c.name}</span>
                        {c.unreadCount > 0 && (
                          <span
                            className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums text-accent"
                            aria-label={`${c.unreadCount} unread`}
                          >
                            <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
                            {c.unreadCount > 99 ? "99+" : c.unreadCount}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-3 grid gap-4 border-t border-border pt-3">
              <ThemePicker />
              <MotionPicker />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-medium text-muted">Theme</p>
      <div role="radiogroup" aria-label="Theme" className="grid grid-cols-4 gap-1 rounded-lg bg-surface-2 p-0.5 sm:gap-0.5">
        {THEMES.map((t) => (
          <button
            key={t.id}
            role="radio"
            aria-checked={theme === t.id}
            onClick={() => setTheme(t.id)}
            className={`min-h-11 rounded-md px-1 text-xs transition-colors md:min-h-8 ${
              theme === t.id ? "bg-surface font-medium text-fg" : "text-muted hover:text-fg"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function MotionPicker() {
  const { motion, setMotion } = useMotion();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-medium text-muted">Animations</p>
      <div
        role="radiogroup"
        aria-label="Animations"
        className="grid grid-cols-3 gap-1 rounded-lg bg-surface-2 p-0.5 sm:gap-0.5"
      >
        {MOTION_OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={motion === o.id}
            title={o.hint}
            onClick={() => setMotion(o.id)}
            className={`min-h-11 rounded-md px-1 text-xs transition-colors md:min-h-8 ${
              motion === o.id ? "bg-surface font-medium text-fg" : "text-muted hover:text-fg"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

type ChannelListRow = { id: string; name: string; thesis_title: string };

async function fetchChannelRow(id: string): Promise<ChannelListRow | null> {
  const { data } = await createClient().from("groups").select("id, name, thesis_title").eq("id", id).maybeSingle();
  return data ?? null;
}

function useChannelsListRealtime(userId: string) {
  const qc = useQueryClient();
  const key = queryKeys.channels;

  // Merge into existing rows so unread counts / read timestamps survive group updates.
  const upsertChannel = (row: ChannelListRow) => {
    qc.setQueryData<ChannelSummary[]>(key, (old = []) => {
      const idx = old.findIndex((c) => c.id === row.id);
      if (idx === -1) {
        return [{ ...row, unreadCount: 0, lastReadAt: null, lastMessageAt: null }, ...old];
      }
      const prev = old[idx];
      const next = old.slice();
      next[idx] = {
        ...prev,
        name: row.name,
        thesis_title: row.thesis_title,
      };
      return next;
    });
  };
  const removeChannel = (id?: string) => {
    if (!id) return;
    qc.setQueryData<ChannelSummary[]>(key, (old = []) => old.filter((c) => c.id !== id));
  };
  const patchChannel = (id: string, updater: (channel: ChannelSummary) => ChannelSummary) => {
    qc.setQueryData<ChannelSummary[]>(key, (old = []) =>
      old.map((c) => (c.id === id ? updater(c) : c)),
    );
  };

  const handlers: RealtimeHandler[] = [
    {
      table: "groups",
      onRow: async (p) => {
        if (p.eventType === "DELETE") {
          removeChannel((p.old as { id?: string }).id);
          return;
        }
        const row = p.new as { id: string; name: string; thesis_title: string };
        upsertChannel({ id: row.id, name: row.name, thesis_title: row.thesis_title });
      },
    },
    {
      table: "group_members",
      onRow: async (p) => {
        if (p.eventType === "DELETE") {
          const old = p.old as { profile_id?: string; group_id?: string };
          if (old.profile_id === userId) removeChannel(old.group_id);
          return;
        }
        const row = p.new as { profile_id: string; group_id: string };
        if (row.profile_id === userId) {
          const fetched = await fetchChannelRow(row.group_id);
          if (fetched) upsertChannel(fetched);
        }
      },
    },
    {
      table: "group_consultants",
      onRow: async (p) => {
        if (p.eventType === "DELETE") {
          const old = p.old as { consultant_id?: string; group_id?: string };
          if (old.consultant_id === userId) removeChannel(old.group_id);
          return;
        }
        const row = p.new as { consultant_id: string; group_id: string; status: string };
        if (row.consultant_id !== userId) return;
        if (row.status === "accepted") {
          const fetched = await fetchChannelRow(row.group_id);
          if (fetched) upsertChannel(fetched);
        } else removeChannel(row.group_id);
      },
    },
    {
      table: "messages",
      event: "INSERT",
      onRow: (p) => {
        const row = p.new as { group_id?: string; created_at?: string; author_id?: string };
        if (!row.group_id || !row.created_at) return;
        patchChannel(row.group_id, (c) => {
          if (c.lastMessageAt && c.lastMessageAt >= row.created_at!) return c;
          const alreadyRead = !!c.lastReadAt && c.lastReadAt >= row.created_at!;
          const mine = row.author_id === userId;
          return {
            ...c,
            lastMessageAt: row.created_at!,
            unreadCount: alreadyRead || mine ? c.unreadCount : c.unreadCount + 1,
          };
        });
      },
    },
    {
      table: "channel_read_states",
      filter: `profile_id=eq.${userId}`,
      onRow: (p) => {
        if (p.eventType === "DELETE") return;
        const row = p.new as { group_id?: string; last_read_at?: string };
        if (!row.group_id || !row.last_read_at) return;
        patchChannel(row.group_id, (c) => {
          const lastReadAt = c.lastReadAt && c.lastReadAt > row.last_read_at! ? c.lastReadAt : row.last_read_at!;
          const covered = !c.lastMessageAt || c.lastMessageAt <= lastReadAt;
          return { ...c, lastReadAt, unreadCount: covered ? 0 : c.unreadCount };
        });
      },
    },
  ];

  useRealtimeHandlers(`channels-list:${userId}`, handlers);
}
