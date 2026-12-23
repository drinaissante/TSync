/** Base account identity: faculty accounts request capabilities, students are advisees. */
export type AccountRole = "faculty" | "advisee";
/** Roles a faculty account can be approved for (per-group assignments use one at a time). */
export type FacultyCapability = "adviser" | "co_adviser" | "consultant";
/** Every role label used across invite links, bookings, admin relations and guide copy. */
export type Role = AccountRole | FacultyCapability;
export type SubRole = "leader" | "member";

export const FACULTY_CAPABILITIES: FacultyCapability[] = ["adviser", "co_adviser", "consultant"];

export const ROLE_LABEL: Record<Role, string> = {
  faculty: "Faculty",
  adviser: "Adviser",
  co_adviser: "Co-Adviser",
  consultant: "Consultant",
  advisee: "Student",
};

export const CAPABILITY_LABEL: Record<FacultyCapability, string> = {
  adviser: "Adviser",
  co_adviser: "Co-Adviser",
  consultant: "Consultant",
};

import pkg from "../../package.json";

/** package.json is the single source of truth. CHANGELOG.md must have a matching top entry. */
export const APP_VERSION: string = pkg.version;
