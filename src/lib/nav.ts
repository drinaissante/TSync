import type { LucideIcon } from "lucide-react";
import { BookOpen, CalendarClock, CalendarDays, ClipboardList, Home, Inbox, ScrollText, ShieldCheck, User, Users } from "lucide-react";
import type { Role } from "@/lib/types";

export type NavItem = { href: string; label: string; icon: LucideIcon };

const ITEMS = {
  dashboard: { href: "/dashboard", label: "Dashboard", icon: Home },
  groups: { href: "/groups", label: "Channels", icon: Users },
  schedule: { href: "/schedule", label: "Schedule", icon: CalendarClock },
  bookings: { href: "/bookings", label: "Bookings", icon: CalendarDays },
  requests: { href: "/requests", label: "Requests", icon: Inbox },
  profile: { href: "/profile", label: "Profile", icon: User },
  changelog: { href: "/changelog", label: "Changelog", icon: ScrollText },
  invites: { href: "/invites", label: "Invite links", icon: ClipboardList },
  guide: { href: "/guide", label: "Thesis guide", icon: BookOpen },
  admin: { href: "/admin", label: "Admin", icon: ShieldCheck },
} satisfies Record<string, NavItem>;

/**
 * Navigation per role. The first three entries are the primary mobile dock slots;
 * everything after them is listed under the "More" sheet. Superadmins get Admin last.
 */
export function navForRole(role: Role, isSuperadmin = false): NavItem[] {
  const items = roleItems(role);
  return isSuperadmin ? [...items, ITEMS.admin] : items;
}

function roleItems(role: Role): NavItem[] {
  switch (role) {
    case "adviser":
    case "co_adviser":
      return [ITEMS.dashboard, ITEMS.groups, ITEMS.schedule, ITEMS.bookings, ITEMS.requests, ITEMS.invites, ITEMS.profile, ITEMS.changelog];
    case "consultant":
      return [ITEMS.groups, ITEMS.schedule, ITEMS.bookings, ITEMS.requests, ITEMS.profile, ITEMS.changelog];
    case "advisee":
      return [ITEMS.groups, ITEMS.bookings, ITEMS.profile, ITEMS.changelog];
  }
}
