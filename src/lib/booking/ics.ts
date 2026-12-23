import type { ConsultationItem } from "@/lib/booking/types";

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** UTC basic format required by iCalendar: YYYYMMDDTHHMMSSZ. */
function formatUtc(date: Date) {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function escapeText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/** RFC 5545 line folding: 75 octets per line, continuation lines start with one space. */
function foldLine(input: string): string[] {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let remaining = input;
  let first = true;
  while (remaining.length > 0) {
    const limit = first ? 75 : 74;
    let bytes = 0;
    let chars = 0;
    for (const ch of remaining) {
      const size = encoder.encode(ch).length;
      if (bytes + size > limit) break;
      bytes += size;
      chars += ch.length;
    }
    if (chars === 0) chars = remaining.length;
    out.push((first ? "" : " ") + remaining.slice(0, chars));
    remaining = remaining.slice(chars);
    first = false;
  }
  return out;
}

function locationFor(item: ConsultationItem): string {
  if (item.mode === "face_to_face") return item.room ?? "";
  if (item.linkSource === "internal") return item.joinCode ? `TSync join code ${item.joinCode}` : "";
  return item.meetingLink ?? "";
}

function descriptionFor(item: ConsultationItem): string {
  const parts = [`Consultation with ${item.hostName} for ${item.groupName}.`, `${item.durationMin} minutes.`];
  if (item.mode === "face_to_face") {
    if (item.room) parts.push(`Location: ${item.room}.`);
  } else if (item.linkSource === "internal") {
    parts.push(
      item.joinCode
        ? `Auto-generated TSync join code: ${item.joinCode}. TSync does not create a video call.`
        : "Auto-generated TSync join page. TSync does not create a video call.",
    );
  } else if (item.meetingLink) {
    parts.push(`Meeting link: ${item.meetingLink}`);
  }
  parts.push("Created by TSync.");
  return parts.join(" ");
}

/** Builds a standalone VCALENDAR document for a booked consultation. */
export function buildConsultationIcs(item: ConsultationItem, now = new Date()): string {
  const start = new Date(item.startsAt);
  const end = new Date(start.getTime() + item.durationMin * 60_000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TSync//Consultation//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${item.id}@tsync`,
    `DTSTAMP:${formatUtc(now)}`,
    `DTSTART:${formatUtc(start)}`,
    `DTEND:${formatUtc(end)}`,
    `SUMMARY:${escapeText(`TSync consultation — ${item.groupName}`)}`,
    `LOCATION:${escapeText(locationFor(item))}`,
    `DESCRIPTION:${escapeText(descriptionFor(item))}`,
  ];
  if (item.mode === "online" && item.linkSource === "pasted" && item.meetingLink) {
    lines.push(`URL:${escapeText(item.meetingLink)}`);
  }
  lines.push("STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR");
  return lines.flatMap(foldLine).join("\r\n") + "\r\n";
}

/** Triggers a client-side .ics download with no server round trip. */
export function downloadConsultationIcs(item: ConsultationItem): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([buildConsultationIcs(item)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `tsync-consultation-${item.id.slice(0, 8)}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
