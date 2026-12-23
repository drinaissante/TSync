"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { IconType } from "react-icons";
import { LuCornerDownLeft as CornerDownLeft, LuHash as Hash, LuSearch as Search } from "react-icons/lu";
import { navForRole } from "@/lib/nav";
import { queryKeys } from "@/lib/query/keys";
import type { ChannelSummary } from "@/lib/query/channels";
import { useWorkspace, type WorkspaceUser } from "@/components/workspace/workspace-context";

type PaletteItem = {
  id: string;
  label: string;
  hint: string;
  icon: IconType;
  href: string;
  section: "Pages" | "Channels";
};

/**
 * Quick launcher for Cmd+K / Ctrl+K. Pages come from the static role nav and channels
 * from the existing TanStack Query cache only — opening or typing makes no requests.
 */
export function CommandPalette({ user }: { user: WorkspaceUser }) {
  const qc = useQueryClient();
  const { navigate } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuery("");
        setActiveIndex(0);
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen((v) => (v ? false : v));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = (document.activeElement as HTMLElement | null) ?? null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    inputRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      restoreFocusRef.current?.focus?.();
    };
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    if (!open) return [];
    const pages: PaletteItem[] = navForRole(user.role, user.isSuperadmin, user.capabilities).map((item) => ({
      id: `page:${item.href}`,
      label: item.label,
      hint: "Page",
      icon: item.icon,
      href: item.href,
      section: "Pages",
    }));
    const cachedChannels = qc.getQueryData<ChannelSummary[]>(queryKeys.channels) ?? [];
    const channels: PaletteItem[] = cachedChannels.map((c) => ({
      id: `channel:${c.id}`,
      label: c.name,
      hint: c.thesis_title || "Channel",
      icon: Hash,
      href: `/groups/${c.id}`,
      section: "Channels",
    }));
    const term = query.trim().toLowerCase();
    const all = [...pages, ...channels];
    if (!term) return all;
    return all.filter(
      (item) => item.label.toLowerCase().includes(term) || item.hint.toLowerCase().includes(term),
    );
  }, [open, qc, query, user.role, user.capabilities, user.isSuperadmin]);

  const safeIndex = items.length === 0 ? 0 : Math.min(activeIndex, items.length - 1);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }, []);

  const choose = useCallback(
    (item: PaletteItem | undefined) => {
      if (!item) return;
      close();
      navigate(item.href);
    },
    [close, navigate],
  );

  if (!open) return null;

  const indexed = items.map((item, index) => ({ item, index }));
  const pages = indexed.filter((x) => x.item.section === "Pages");
  const channels = indexed.filter((x) => x.item.section === "Channels");
  const sections = [
    { title: "Pages", rows: pages },
    { title: "Channels", rows: channels },
  ].filter((s) => s.rows.length > 0);

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (items.length > 0) setActiveIndex((safeIndex + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length > 0) setActiveIndex((safeIndex - 1 + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(items[safeIndex]);
    }
  }

  function trapTab(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "Tab" || !panelRef.current) return;
    const focusable = panelRef.current.querySelectorAll<HTMLElement>("input, button:not([disabled])");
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
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/40 p-4 pt-[12vh] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close command palette"
        onClick={close}
        className="absolute inset-0 cursor-default"
      />
      <div
        ref={panelRef}
        onKeyDown={trapTab}
        className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-surface shadow-xl"
      >
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-autocomplete="list"
            aria-activedescendant={items.length > 0 ? `command-item-${safeIndex}` : undefined}
            aria-label="Jump to a page or channel"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            placeholder="Jump to a page or channel…"
            className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted sm:text-sm"
          />
          <kbd className="hidden shrink-0 rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted sm:inline">
            Esc
          </kbd>
        </div>

        <div
          id="command-palette-list"
          role="listbox"
          aria-label="Results"
          className="max-h-[60dvh] overflow-y-auto p-1.5"
        >
          {items.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted">No pages or channels match that search.</p>
          ) : (
            sections.map((section) => (
              <div key={section.title} className="mb-1 last:mb-0">
                <p className="px-2.5 pb-1 pt-2 text-xs font-medium text-muted">{section.title}</p>
                <div role="group" aria-label={section.title} className="grid gap-0.5">
                  {section.rows.map(({ item, index }) => {
                    const active = index === safeIndex;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        id={`command-item-${index}`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => choose(item)}
                        className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors ${
                          active ? "bg-surface-2 text-fg" : "text-fg hover:bg-surface-2"
                        }`}
                      >
                        <Icon className={`size-4 shrink-0 ${active ? "text-accent" : "text-muted"}`} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        <span className="hidden max-w-44 truncate text-xs text-muted sm:inline">{item.hint}</span>
                        {active && <CornerDownLeft className="size-3.5 shrink-0 text-muted" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden items-center gap-3 border-t border-border px-3 py-2 font-mono text-[11px] text-muted sm:flex">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>esc close</span>
          <span className="ml-auto">⌘K / Ctrl K</span>
        </div>
      </div>
    </div>
  );
}
