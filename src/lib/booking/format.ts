export function formatWhen(iso: string) {
  return new Date(iso).toLocaleString([], { weekday: "short", dateStyle: "medium", timeStyle: "short" });
}

export function viewerTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}
