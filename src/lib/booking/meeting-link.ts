/** Mirrors the database check in 06_booking.sql. Google Meet and Microsoft Teams only. */
const PATTERNS = [
  /^https:\/\/meet\.google\.com\/[a-z0-9-]+(\?.*)?$/i,
  /^https:\/\/teams\.microsoft\.com\/l\/meetup-join\/.+/i,
  /^https:\/\/teams\.live\.com\/.+/i,
];

export function validateMeetingLink(raw: string): { url: string } | { error: string } {
  const value = raw.trim();
  if (!value) return { error: "Paste a meeting link." };
  if (!PATTERNS.some((p) => p.test(value))) {
    return { error: "Use a Google Meet link (meet.google.com/…) or a Microsoft Teams link (teams.microsoft.com or teams.live.com)." };
  }
  return { url: value };
}
