"use client";

import { memo, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LuCalendarClock as CalendarClock, LuClock as Clock, LuLoaderCircle as Loader2, LuPlus as Plus, LuTrash2 as Trash2, LuVideo as Video, LuMapPin as MapPin } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { cancelConsultationAction } from "@/app/(app)/bookings/actions";
import { TimetableScanner } from "@/components/schedule/timetable-scanner";
import { LocalTime } from "@/components/ui/local-time";
import { TIMEZONES } from "@/lib/booking/timezones";

const WHEN: Intl.DateTimeFormatOptions = { weekday: "short", dateStyle: "medium", timeStyle: "short" };

export type AvailabilityRow = {
  id: string;
  kind: "available" | "busy";
  source: "manual" | "ai";
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  label: string;
};

export type HostedBooking = {
  id: string;
  startsAt: string;
  durationMin: number;
  mode: "face_to_face" | "online";
  room: string | null;
  linkSource: "pasted" | "internal" | null;
  groupName: string;
  requesterName: string;
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function ScheduleEditor({
  userId,
  initialTimezone,
  initialTimezoneAuto,
  initialBuffer,
  availability,
  hosted,
}: {
  userId: string;
  initialTimezone: string;
  initialTimezoneAuto: boolean;
  initialBuffer: number;
  availability: AvailabilityRow[];
  hosted: HostedBooking[];
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="grid min-w-0 gap-6">
        <SettingsCard
          userId={userId}
          initialTimezone={initialTimezone}
          initialTimezoneAuto={initialTimezoneAuto}
          initialBuffer={initialBuffer}
        />
        <TimetableScanner userId={userId} />
        <AvailabilityCard userId={userId} rows={availability} />
      </div>
      <aside className="min-w-0">
        <h2 className="mb-3 text-sm font-semibold">Upcoming bookings with you</h2>
        <HostedList items={hosted} />
      </aside>
    </div>
  );
}

const cardCls = "grid gap-4 rounded-xl border border-border bg-surface p-4 sm:p-5";
const inputCls = "h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring";

/** Browser zone if it is in the static list; never called during render. */
function browserTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && TIMEZONES.includes(zone) ? zone : null;
  } catch {
    return null;
  }
}

const SettingsCard = memo(function SettingsCard({
  userId,
  initialTimezone,
  initialTimezoneAuto,
  initialBuffer,
}: {
  userId: string;
  initialTimezone: string;
  initialTimezoneAuto: boolean;
  initialBuffer: number;
}) {
  const [tz, setTz] = useState(initialTimezone);
  const [auto, setAuto] = useState(initialTimezoneAuto);
  const [buffer, setBuffer] = useState(initialBuffer);
  const [saving, startTransition] = useTransition();
  const detected = useRef(false);
  // Static list from the repo: Intl.supportedValuesOf differs between Node and browsers and breaks hydration.
  const zones = useMemo(
    () => (TIMEZONES.includes(initialTimezone) ? TIMEZONES : [initialTimezone, ...TIMEZONES]),
    [initialTimezone],
  );

  // Auto mode: adopt the browser's time zone once after mount and save it silently.
  // Detection stays out of render so server and client HTML match.
  useEffect(() => {
    if (detected.current) return;
    detected.current = true;
    if (!auto) return;
    const zone = browserTimeZone();
    if (!zone || zone === tz) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTz(zone);
    void createClient()
      .from("profiles")
      .update({ timezone: zone, timezone_auto: true })
      .eq("id", userId)
      .then(({ error }: { error: { message: string } | null }) => {
        if (error) toast.error("Could not save your detected timezone. Pick it manually and save.");
        else toast.success(`Timezone set to ${zone} from your browser.`);
      });
  }, [auto, tz, userId]);

  function save() {
    startTransition(async () => {
      const { error } = await createClient()
        .from("profiles")
        .update({
          timezone: tz,
          timezone_auto: auto,
          booking_buffer_min: Math.min(60, Math.max(0, Math.round(buffer))),
        })
        .eq("id", userId);
      if (error) toast.error("Could not save settings.");
      else toast.success("Booking settings saved.");
    });
  }

  function useBrowserZone() {
    const zone = browserTimeZone();
    if (!zone) {
      toast.error("Could not detect your browser timezone. Pick one from the list.");
      return;
    }
    setTz(zone);
    setAuto(true);
    startTransition(async () => {
      const { error } = await createClient()
        .from("profiles")
        .update({ timezone: zone, timezone_auto: true })
        .eq("id", userId);
      if (error) toast.error("Could not save the detected timezone.");
      else toast.success(`Timezone set to ${zone} from your browser.`);
    });
  }

  return (
    <section className={cardCls}>
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Clock className="size-4" /> Booking settings</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-1.5 text-sm">
          <label className="grid gap-1.5">
            <span className="font-medium">Your timezone</span>
            <select value={tz} onChange={(e) => { setTz(e.target.value); setAuto(false); }} className={inputCls}>
              {zones.map((z) => (
                <option key={z} value={z}>{z}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span>{auto ? "Auto-detected from your browser." : "Set manually."}</span>
            {!auto && (
              <button type="button" onClick={useBrowserZone} disabled={saving} className="text-accent underline underline-offset-2 disabled:opacity-60">
                Use browser timezone
              </button>
            )}
          </div>
        </div>
        <label className="grid gap-1.5 content-start text-sm">
          <span className="font-medium">Buffer between bookings (minutes)</span>
          <input
            type="number"
            min={0}
            max={60}
            value={buffer}
            onChange={(e) => setBuffer(Number(e.target.value))}
            className={inputCls}
          />
        </label>
      </div>
      <div className="flex justify-end">
        <button onClick={save} disabled={saving} className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-60">
          {saving && <Loader2 className="size-4 animate-spin" />} Save settings
        </button>
      </div>
    </section>
  );
});

const AvailabilityCard = memo(function AvailabilityCard({ userId, rows }: { userId: string; rows: AvailabilityRow[] }) {
  const router = useRouter();
  const [kind, setKind] = useState<"available" | "busy">("available");
  const [day, setDay] = useState(1);
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("12:00");
  const [label, setLabel] = useState("");
  const [saving, startTransition] = useTransition();

  const byDay = useMemo(() => {
    const map = new Map<number, AvailabilityRow[]>();
    for (const r of rows) map.set(r.dayOfWeek, [...(map.get(r.dayOfWeek) ?? []), r]);
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [rows]);

  function add() {
    if (end <= start) return toast.error("End time must be after start time.");
    startTransition(async () => {
      const { error } = await createClient().from("availability_blocks").insert({
        owner_id: userId,
        kind,
        source: "manual",
        day_of_week: day,
        start_time: start,
        end_time: end,
        label: label.trim().slice(0, 120),
      });
      if (error) {
        toast.error("That block could not be saved.");
        return;
      }
      setLabel("");
      toast.success(kind === "available" ? "Availability added." : "Busy block added.");
      router.refresh();
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      const { error } = await createClient().from("availability_blocks").delete().eq("id", id);
      if (error) {
        toast.error("Could not remove that block.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <section className={cardCls}>
      <h2 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4" /> Weekly availability</h2>

      <div className="grid gap-3 rounded-lg bg-surface-2 p-3 sm:grid-cols-[auto_1fr_auto_auto_auto] sm:items-end">
        <div role="radiogroup" aria-label="Block type" className="grid grid-cols-2 gap-1 rounded-lg bg-surface p-1 text-xs">
          {(["available", "busy"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={`rounded-md px-3 py-1.5 ${kind === k ? "bg-accent text-accent-fg" : ""}`}
            >
              {k === "available" ? "Available" : "Busy"}
            </button>
          ))}
        </div>
        <label className="grid gap-1 text-xs text-muted">
          Day
          <select value={day} onChange={(e) => setDay(Number(e.target.value))} className={inputCls}>
            {DAYS.map((d, i) => (
              <option key={d} value={i}>{d}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted">
          From
          <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className={inputCls} />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          To
          <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={inputCls} />
        </label>
        <button onClick={add} disabled={saving} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg disabled:opacity-60">
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add
        </button>
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={120}
          placeholder="Label (optional), e.g. Lecture CS 401"
          className={`${inputCls} sm:col-span-5`}
        />
      </div>

      {byDay.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">No availability yet. Add a window above so students can book.</p>
      ) : (
        <ul className="grid gap-4">
          {byDay.map(([d, list]) => (
            <li key={d} className="grid gap-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">{DAYS[d]}</p>
              {list.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <span className={`mr-2 rounded-full px-2 py-0.5 text-[11px] font-medium ${r.kind === "available" ? "bg-success/15 text-success" : "bg-danger/15 text-danger"}`}>
                      {r.kind === "available" ? "Available" : "Busy"}
                    </span>
                    {r.startTime}–{r.endTime}
                    {r.label && <span className="text-muted"> · {r.label}</span>}
                    {r.source === "ai" && <span className="ml-2 text-[11px] text-muted">(from timetable scan)</span>}
                  </div>
                  <button onClick={() => remove(r.id)} aria-label="Remove block" className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-surface-2">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
});

const HostedList = memo(function HostedList({ items }: { items: HostedBooking[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);

  if (items.length === 0) {
    return <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted">No upcoming bookings.</p>;
  }

  async function cancel(id: string) {
    if (!window.confirm("Cancel this booking? The slot will be released.")) return;
    setPendingId(id);
    const res = await cancelConsultationAction(id);
    setPendingId(null);
    if (res.ok) {
      toast.success("Booking cancelled.");
      router.refresh();
    } else toast.error(res.error);
  }

  return (
    <ul className="grid gap-2">
      {items.map((b) => (
        <li key={b.id} className="grid gap-1 rounded-xl border border-border bg-surface p-3">
          <p className="text-sm font-medium">
            <LocalTime value={b.startsAt} options={WHEN} />
          </p>
          <p className="truncate text-xs text-muted">{b.requesterName} · {b.groupName} · {b.durationMin} min</p>
          <p className="flex items-center gap-1 text-xs text-muted">
            {b.mode === "face_to_face" ? <MapPin className="size-3.5" /> : <Video className="size-3.5" />}
            {b.mode === "face_to_face" ? b.room : b.linkSource === "internal" ? "Auto-generated code" : "Your meeting link"}
          </p>
          <button
            onClick={() => cancel(b.id)}
            disabled={pendingId === b.id}
            className="mt-1 w-fit rounded-lg border border-danger/40 px-3 py-1 text-xs font-medium text-danger disabled:opacity-60"
          >
            Cancel
          </button>
        </li>
      ))}
    </ul>
  );
});
