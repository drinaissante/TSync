"use client";

import { createContext, useContext } from "react";
import type { Role } from "@/lib/types";

export type WorkspaceUser = {
  id: string;
  role: Role;
  fullName: string;
  isSuperadmin: boolean;
};

type WorkspaceNav = {
  path: string;
  navigate: (path: string, opts?: { replace?: boolean }) => void;
  /** Updates the signed-in user's display name in the live shell after a profile edit. */
  setDisplayName: (name: string) => void;
};

export const WorkspaceContext = createContext<WorkspaceNav>({
  path: "/dashboard",
  navigate: () => {},
  setDisplayName: () => {},
});

export function useWorkspace() {
  return useContext(WorkspaceContext);
}
