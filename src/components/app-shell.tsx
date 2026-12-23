"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LuEllipsisVertical as MoreVertical, LuX as X, LuLogOut as LogOut } from "react-icons/lu";
import { navForRole, type NavItem } from "@/lib/nav";
import { ROLE_LABEL, APP_VERSION, type AccountRole, type FacultyCapability } from "@/lib/types";
import { THEMES } from "@/lib/theme";
import { useTheme } from "@/components/providers";

const PRIMARY_SLOTS = 3;

type Props = {
  role: AccountRole;
  isSuperadmin: boolean;
  capabilities?: FacultyCapability[];
  displayName: string;
  children: React.ReactNode;
  signOutAction?: () => void;
};

export function AppShell({ role, isSuperadmin, capabilities = [], displayName, children, signOutAction }: Props) {
  const items = navForRole(role, isSuperadmin, capabilities);
  return (
    <div className="min-h-dvh flex flex-col">
      <div className="flex flex-1">
        <aside className="hidden md:flex w-60 shrink-0 flex-col gap-1 border-r border-border bg-surface px-4 py-5 sticky top-0 h-dvh">
          <Brand />
          <nav aria-label="Primary" className="mt-7 flex flex-col gap-0.5">
            {items.map((item) => (
              <DesktopLink key={item.href} item={item} />
            ))}
          </nav>
          <div className="mt-auto">
            <ThemePicker />
          </div>
        </aside>

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border bg-surface/90 backdrop-blur px-4 h-14">
            <div className="md:hidden">
              <Brand compact />
            </div>
            <div className="hidden md:block text-xs text-muted">Signed in as</div>
            <div className="flex items-center gap-3 min-w-0">
              <div className="min-w-0 text-right">
                <p className="text-sm font-medium truncate max-w-40">{displayName}</p>
                <p className="text-xs text-muted">{ROLE_LABEL[role]}</p>
              </div>
              {signOutAction && (
                <form action={signOutAction}>
                  <button
                    className="grid place-items-center size-9 rounded-lg border border-border hover:bg-surface-2 transition-colors"
                    aria-label="Sign out"
                    title="Sign out"
                  >
                    <LogOut className="size-4" />
                  </button>
                </form>
              )}
            </div>
          </header>

          <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-7 pb-28 md:pb-12">{children}</main>

          <AppFooter />
        </div>
      </div>

      <MobileDock items={items} />
    </div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" prefetch={false} className="flex items-baseline gap-2">
      <span className="font-serif text-xl font-medium tracking-tight">TSync</span>
      {!compact && <span className="text-[11px] text-muted">Thesis workspace</span>}
    </Link>
  );
}

function DesktopLink({ item }: { item: NavItem }) {
  const pathname = usePathname();
  const active = pathname === item.href || pathname.startsWith(item.href + "/");
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      prefetch={false}
      aria-current={active ? "page" : undefined}
      className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors ${
        active ? "bg-surface-2 font-medium text-fg" : "text-muted hover:bg-surface-2 hover:text-fg"
      }`}
    >
      <Icon className={`size-4 shrink-0 ${active ? "text-accent" : ""}`} />
      {item.label}
    </Link>
  );
}

function MobileDock({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const [shownPath, setShownPath] = useState(pathname);
  const primary = items.slice(0, PRIMARY_SLOTS);
  const overflow = items.slice(PRIMARY_SLOTS);

  if (shownPath !== pathname) {
    setShownPath(pathname);
    setMoreOpen(false);
  }

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMoreOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  return (
    <>
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="grid grid-cols-4">
          {primary.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center gap-1 py-2.5 text-[11px] ${
                    active ? "text-fg font-medium" : "text-muted"
                  }`}
                >
                  <Icon className={`size-5 ${active ? "text-accent" : ""}`} />
                  {item.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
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
        <div className="md:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="More">
          <button className="absolute inset-0 bg-black/40" aria-label="Close" onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-border bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-serif text-lg">More</h2>
              <button className="size-9 grid place-items-center rounded-lg hover:bg-surface-2" onClick={() => setMoreOpen(false)} aria-label="Close menu">
                <X className="size-4" />
              </button>
            </div>
            <ul className="grid gap-0.5">
              {overflow.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link href={item.href} prefetch={false} className="flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-sm hover:bg-surface-2">
                      <Icon className="size-5 text-muted" />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 border-t border-border pt-3">
              <ThemePicker />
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
      <div role="radiogroup" aria-label="Theme" className="grid grid-cols-4 gap-0.5 rounded-lg bg-surface-2 p-0.5">
        {THEMES.map((t) => (
          <button
            key={t.id}
            role="radio"
            aria-checked={theme === t.id}
            onClick={() => setTheme(t.id)}
            className={`rounded-md px-1 py-1.5 text-xs transition-colors ${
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

export function AppFooter() {
  return (
    <footer className="border-t border-border bg-surface mt-auto">
      <div className="mx-auto max-w-6xl px-4 py-3 pb-24 md:pb-3 flex flex-col gap-1 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>
          © <span suppressHydrationWarning>{new Date().getFullYear()}</span> TSync · <span className="font-mono">v{APP_VERSION}</span> ·{" "}
          <a href="/changelog" className="underline underline-offset-2 hover:text-fg">Changelog</a>
        </p>
        <p>Timetable scanning sends the file to Google Gemini. Meeting codes are generated only when you choose it.</p>
      </div>
    </footer>
  );
}
