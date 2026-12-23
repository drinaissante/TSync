"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { DEFAULT_THEME, THEME_STORAGE_KEY, type ThemeId } from "@/lib/theme";
import { MOTION_STORAGE_KEY, type MotionPreference } from "@/lib/motion";

type ThemeCtx = { theme: ThemeId; setTheme: (t: ThemeId) => void };
const ThemeContext = createContext<ThemeCtx>({ theme: DEFAULT_THEME, setTheme: () => {} });

export function useTheme() {
  return useContext(ThemeContext);
}

type MotionCtx = { motion: MotionPreference; setMotion: (m: MotionPreference) => void };
const MotionContext = createContext<MotionCtx>({ motion: "system", setMotion: () => {} });

export function useMotion() {
  return useContext(MotionContext);
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 3 * 60 * 1000,
        gcTime: 15 * 60 * 1000,
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  });
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(makeQueryClient);
  const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME);
  const [motion, setMotionState] = useState<MotionPreference>("system");

  useEffect(() => {
    const stored = document.documentElement.getAttribute("data-theme") as ThemeId | null;
    // The pre-hydration script sets data-theme; this syncs React state with it once on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stored) setThemeState(stored);

    const storedMotion = document.documentElement.getAttribute("data-motion");
    if (storedMotion === "full" || storedMotion === "reduced") {
      setMotionState(storedMotion);
    }
  }, []);

  const setTheme = useCallback((t: ThemeId) => {
    setThemeState(t);
    document.documentElement.setAttribute("data-theme", t);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, t);
    } catch {}
  }, []);

  const setMotion = useCallback((m: MotionPreference) => {
    setMotionState(m);
    if (m === "system") document.documentElement.removeAttribute("data-motion");
    else document.documentElement.setAttribute("data-motion", m);
    try {
      localStorage.setItem(MOTION_STORAGE_KEY, m);
    } catch {}
  }, []);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  const motionValue = useMemo(() => ({ motion, setMotion }), [motion, setMotion]);

  return (
    <ThemeContext.Provider value={value}>
      <MotionContext.Provider value={motionValue}>
        <QueryClientProvider client={client}>
          {children}
          <Toaster position="top-center" richColors closeButton />
        </QueryClientProvider>
      </MotionContext.Provider>
    </ThemeContext.Provider>
  );
}
