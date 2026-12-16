export type Role = "adviser" | "co_adviser" | "consultant" | "advisee";
export type SubRole = "leader" | "member";

export const ROLE_LABEL: Record<Role, string> = {
  adviser: "Adviser",
  co_adviser: "Co-Adviser",
  consultant: "Consultant",
  advisee: "Advisee",
};

import pkg from "../../package.json";

/** package.json is the single source of truth. CHANGELOG.md must have a matching top entry. */
export const APP_VERSION: string = pkg.version;
