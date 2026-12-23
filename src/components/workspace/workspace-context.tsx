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
};

export const WorkspaceContext = createContext<WorkspaceNav>({
  path: "/dashboard",
  navigate: () => {},
});

export function useWorkspace() {
  return useContext(WorkspaceContext);
}
