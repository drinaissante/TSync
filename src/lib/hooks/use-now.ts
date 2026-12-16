"use client";

import { useEffect, useState } from "react";

/**
 * Current timestamp after mount; 0 on the server and during hydration.
 * Time-dependent UI (upcoming/past grouping, expiry) renders from 0 first so the
 * server and client markup match, then settles once mounted.
 */
export function useNow(): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    // One-time sync with the browser clock after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
  }, []);
  return now;
}
