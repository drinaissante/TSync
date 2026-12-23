"use client";

import { useEffect, useState } from "react";

type Kind = "datetime" | "date" | "time";

const LOCALE = "en-US";

/**
 * Formats a timestamp first in UTC (server and first client render agree) and then in the
 * viewer's time zone after mount, so server HTML and hydration markup never differ.
 */
function fallbackOptions(kind: Kind, timeZone: string): Intl.DateTimeFormatOptions {
  if (kind === "date") return { dateStyle: "medium", timeZone };
  if (kind === "time") return { timeStyle: "short", timeZone };
  return { dateStyle: "medium", timeStyle: "short", timeZone };
}

function formatValue(value: string, kind: Kind, options: Intl.DateTimeFormatOptions | undefined, timeZone: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const opts = { ...options, timeZone };
  try {
    if (kind === "date") return date.toLocaleDateString(LOCALE, opts);
    if (kind === "time") return date.toLocaleTimeString(LOCALE, opts);
    return date.toLocaleString(LOCALE, opts);
  } catch {
    // Invalid option combinations (e.g. weekday + dateStyle) fall back safely instead of crashing.
    const safe = fallbackOptions(kind, timeZone);
    if (kind === "date") return date.toLocaleDateString(LOCALE, safe);
    if (kind === "time") return date.toLocaleTimeString(LOCALE, safe);
    return date.toLocaleString(LOCALE, safe);
  }
}

function localTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function LocalTime({
  value,
  kind = "datetime",
  options,
  className,
}: {
  value: string;
  kind?: Kind;
  options?: Intl.DateTimeFormatOptions;
  className?: string;
}) {
  const optsKey = JSON.stringify(options ?? {});
  const [text, setText] = useState(() => formatValue(value, kind, options, "UTC"));

  useEffect(() => {
    // The browser's time zone is only known after mount, so the local format is applied here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(formatValue(value, kind, JSON.parse(optsKey) as Intl.DateTimeFormatOptions, localTimeZone()));
  }, [value, kind, optsKey]);

  return (
    <time dateTime={value} className={className} suppressHydrationWarning>
      {text}
    </time>
  );
}

/** Displays the viewer's time zone; renders UTC first so hydration matches. */
export function LocalTimeZone() {
  const [zone, setZone] = useState("UTC");
  useEffect(() => {
    // Browser time zone is only known after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setZone(localTimeZone());
  }, []);
  return <>{zone}</>;
}
