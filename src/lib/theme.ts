export const THEMES = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "pink", label: "Pink" },
  { id: "green", label: "Green" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const THEME_STORAGE_KEY = "tsync-theme";
export const DEFAULT_THEME: ThemeId = "light";

/** The pre-hydration theme script lives in public/theme-init.js and must list the same themes. */
