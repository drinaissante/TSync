import type { IconType } from "react-icons";
import { LuBookOpen as BookOpen, LuCalendarClock as CalendarClock, LuCalendarDays as CalendarDays, LuClipboardList as ClipboardList, LuHouse as Home, LuInbox as Inbox, LuScrollText as ScrollText, LuShieldCheck as ShieldCheck, LuUser as User, LuUsers as Users } from "react-icons/lu";
import type { AccountRole, FacultyCapability } from "@/lib/types";

export type NavItem = { href: string; label: string; icon: IconType };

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
  adminRequests: { href: "/admin/requests", label: "Role requests", icon: ClipboardList },
} satisfies Record<string, NavItem>;

/**
 * Navigation per account type and approved capabilities. The first three entries are
 * primary mobile dock slots; everything after them is listed under the "More" sheet.
 * Superadmins get Admin and Role requests last.
 */
export function navForRole(
  role: AccountRole,
  isSuperadmin = false,
  capabilities: FacultyCapability[] = [],
): NavItem[] {
  const items = [...roleItems(role, capabilities), ITEMS.guide];
  return isSuperadmin ? [...items, ITEMS.admin, ITEMS.adminRequests] : items;
}

function roleItems(role: AccountRole, capabilities: FacultyCapability[]): NavItem[] {
  if (role === "advisee") {
    return [ITEMS.groups, ITEMS.bookings, ITEMS.profile, ITEMS.changelog];
  }

  const canAdvise = capabilities.includes("adviser") || capabilities.includes("co_adviser");
  const canHost = capabilities.length > 0;
  const items: NavItem[] = [ITEMS.dashboard, ITEMS.groups];
  if (canHost) items.push(ITEMS.schedule);
  items.push(ITEMS.bookings);
  if (canHost) items.push(ITEMS.requests);
  if (canAdvise) items.push(ITEMS.invites);
  items.push(ITEMS.profile, ITEMS.changelog);
  return items;
}
