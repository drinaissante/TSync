export const THEMES = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "pink", label: "Pink" },
  { id: "green", label: "Green" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const THEME_STORAGE_KEY = "tsync-theme";
export const DEFAULT_THEME: ThemeId = "light";

/** Inline script run before hydration to avoid a theme flash. */
export const themeInitScript = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");var ok=${JSON.stringify(
  THEMES.map((t) => t.id),
)};if(ok.indexOf(t)<0)t="${DEFAULT_THEME}";document.documentElement.setAttribute("data-theme",t);}catch(e){}})();`;
