export type Role = "adviser" | "co_adviser" | "consultant" | "advisee";
export type SubRole = "leader" | "member";

export const ROLE_LABEL: Record<Role, string> = {
  adviser: "Adviser",
  co_adviser: "Co-Adviser",
  consultant: "Consultant",
  advisee: "Advisee",
};

export const APP_VERSION = "0.1.0";
