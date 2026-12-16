import { z } from "zod";

export const TIMETABLE_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export const TIMETABLE_MAX_BYTES = 10 * 1024 * 1024;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const blockSchema = z.object({
  day_of_week: z.number().int().min(0).max(6),
  start_time: z.string().regex(TIME),
  end_time: z.string().regex(TIME),
  label: z.string().trim().max(120),
});

export type ScannedBlock = z.infer<typeof blockSchema>;

export const extractionSchema = z.object({
  blocks: z.array(blockSchema).max(120),
  notes: z.string().max(500).optional().default(""),
});

/** Keeps only valid, forward-running blocks, sorted and de-duplicated. */
export function normalizeBlocks(blocks: ScannedBlock[]): ScannedBlock[] {
  const seen = new Set<string>();
  return blocks
    .filter((b) => b.end_time > b.start_time)
    .sort((a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time))
    .filter((b) => {
      const key = `${b.day_of_week}|${b.start_time}|${b.end_time}|${b.label}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export const extractionResponseSchema = {
  type: "OBJECT",
  properties: {
    blocks: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          day_of_week: { type: "INTEGER" },
          start_time: { type: "STRING" },
          end_time: { type: "STRING" },
          label: { type: "STRING" },
        },
        required: ["day_of_week", "start_time", "end_time", "label"],
      },
    },
    notes: { type: "STRING" },
  },
  required: ["blocks"],
};

export const TIMETABLE_PROMPT = `You read a personal teaching or class timetable.
Return every fixed commitment the person cannot be booked during: classes, labs, lectures, tutorials, and other scheduled blocks.

Rules:
- day_of_week: 0 = Sunday, 1 = Monday, 2 = Tuesday, 3 = Wednesday, 4 = Thursday, 5 = Friday, 6 = Saturday.
- start_time and end_time: 24-hour "HH:MM".
- label: the course code or name, short. Use an empty string if none is shown.
- Skip empty cells, legends, room-only text, and headers.
- If the file is not a timetable, return an empty "blocks" array and explain briefly in "notes".
- Respond with JSON only.`;
