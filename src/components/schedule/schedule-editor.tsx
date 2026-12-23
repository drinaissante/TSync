"use client";

import { memo, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuLoaderCircle as Loader2, LuPlus as Plus, LuTrash2 as Trash2, LuVideo as Video, LuMapPin as MapPin } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { cancelConsultationAction } from "@/app/(app)/bookings/actions";
import { TimetableScanner } from "@/components/schedule/timetable-scanner";
import { LocalTime } from "@/components/ui/local-time";
import { TIMEZONES } from "@/lib/booking/timezones";
import { queryKeys } from "@/lib/query/keys";
import type { ScheduleBundle } from "@/lib/query/workspace";
import type { ConsultationItem } from "@/lib/booking/types";

const WHEN: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };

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

function browserTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && TIMEZONES.includes(zone) ? zone : null;
  } catch {
    return null;
  }
}

export function ScheduleEditor({ userId, schedule }: { userId: string; schedule: ScheduleBundle }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="grid min-w-0 gap-6">
        <SettingsCard
          userId={userId}
          timezone={schedule.timezone}
          timezoneAuto={schedule.timezoneAuto}
          bufferMin={schedule.bufferMin}
        />
        <TimetableScanner userId={userId} />
        <AvailabilityCard userId={userId} rows={schedule.availability} />
      </div>
      <aside className="min-w-0">
        <h2 className="mb-3 text-sm font-medium">Upcoming bookings with you</h2>
        <HostedList userId={userId} items={schedule.hosted} />
      </aside>
    </div>
  );
}

const cardCls = "grid gap-4 rounded-xl border border-border bg-surface p-4 sm:p-5";
const inputCls = "h-11 sm:h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring";

const SettingsCard = memo(function SettingsCard({
  userId,
  timezone,
  timezoneAuto,
  bufferMin,
}: {
  userId: string;
  timezone: string;
  timezoneAuto: boolean;
  bufferMin: number;
}) {
  const qc = useQueryClient();
  const key = queryKeys.schedule(userId);
  const [tz, setTz] = useState(timezone);
  const [auto, setAuto] = useState(timezoneAuto);
  const [buffer, setBuffer] = useState(bufferMin);
  const detected = useRef(false);
  const zones = useMemo(
    () => (TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES]),
    [timezone],
  );

  const patchSchedule = (patch: Partial<ScheduleBundle>) =>
    qc.setQueryData<ScheduleBundle>(key, (prev) => (prev ? { ...prev, ...patch } : prev));

  const saveMutation = useMutation({
    mutationFn: async (next: { timezone: string; timezoneAuto: boolean; bufferMin: number }) => {
      const { error } = await createClient()
        .from("profiles")
        .update({
          timezone: next.timezone,
          timezone_auto: next.timezoneAuto,
          booking_buffer_min: Math.min(60, Math.max(0, Math.round(next.bufferMin))),
        })
        .eq("id", userId);
      if (error) throw error;
      return next;
    },
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ScheduleBundle>(key);
      patchSchedule({ timezone: next.timezone, timezoneAuto: next.timezoneAuto, bufferMin: next.bufferMin });
      return { previous };
    },
    onError: (error, _next, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      toast.error("Could not save settings.");
    },
    onSuccess: () => toast.success("Booking settings saved."),
    onSettled: () => {},
  });

  // Auto mode: adopt the browser's time zone once after mount and save it silently.
  useEffect(() => {
    if (detected.current) return;
    detected.current = true;
    if (!auto) return;
    const zone = browserTimeZone();
    if (!zone || zone === tz) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTz(zone);
    patchSchedule({ timezone: zone, timezoneAuto: true });
    void createClient()
      .from("profiles")
      .update({ timezone: zone, timezone_auto: true })
      .eq("id", userId)
      .then(({ error }: { error: { message: string } | null }) => {
        if (error) toast.error("Could not save your detected timezone. Pick it manually and save.");
        else toast.success(`Timezone set to ${zone} from your browser.`);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function save() {
    saveMutation.mutate({ timezone: tz, timezoneAuto: auto, bufferMin: buffer });
  }

  function useBrowserZone() {
    const zone = browserTimeZone();
    if (!zone) {
      toast.error("Could not detect your browser timezone. Pick one from the list.");
      return;
    }
    setTz(zone);
    setAuto(true);
    saveMutation.mutate({ timezone: zone, timezoneAuto: true, bufferMin: buffer });
  }

  const saving = saveMutation.isPending;

  return (
    <section className={cardCls}>
      <h2 className="text-sm font-medium">Booking settings</h2>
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
              <button type="button" onClick={useBrowserZone} disabled={saving} className="inline-flex min-h-11 items-center text-accent underline underline-offset-2 disabled:opacity-60 sm:min-h-0">
                Use browser timezone
              </button>
            )}
          </div>
        </div>
        <label className="grid content-start gap-1.5 text-sm">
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
        <button onClick={save} disabled={saving} className="inline-flex h-11 sm:h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-60">
          {saving && <Loader2 className="size-4 animate-spin" />} Save settings
        </button>
      </div>
    </section>
  );
});

const AvailabilityCard = memo(function AvailabilityCard({ userId, rows }: { userId: string; rows: AvailabilityRow[] }) {
  const qc = useQueryClient();
  const key = queryKeys.schedule(userId);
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

  const sortRows = (list: AvailabilityRow[]) =>
    list.slice().sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));

  function add() {
    if (end <= start) return toast.error("End time must be after start time.");
    const tempId = `temp-${crypto.randomUUID()}`;
    const optimistic: AvailabilityRow = {
      id: tempId,
      kind,
      source: "manual",
      dayOfWeek: day,
      startTime: start,
      endTime: end,
      label: label.trim().slice(0, 120),
    };
    startTransition(async () => {
      const previous = qc.getQueryData<ScheduleBundle>(key);
      qc.setQueryData<ScheduleBundle>(key, (prev) =>
        prev ? { ...prev, availability: sortRows([...prev.availability, optimistic]) } : prev,
      );
      const { data, error } = await createClient()
        .from("availability_blocks")
        .insert({
          owner_id: userId,
          kind,
          source: "manual",
          day_of_week: day,
          start_time: start,
          end_time: end,
          label: optimistic.label,
        })
        .select("id")
        .single();
      if (error || !data) {
        if (previous) qc.setQueryData(key, previous);
        toast.error("That block could not be saved.");
        return;
      }
      qc.setQueryData<ScheduleBundle>(key, (prev) =>
        prev
          ? {
              ...prev,
              availability: sortRows([
                ...prev.availability.filter((r) => r.id !== tempId && r.id !== data.id),
                { ...optimistic, id: data.id },
              ]),
            }
          : prev,
      );
      setLabel("");
      toast.success(kind === "available" ? "Availability added." : "Busy block added.");
    });
  }

  function remove(id: string) {
    const previous = qc.getQueryData<ScheduleBundle>(key);
    qc.setQueryData<ScheduleBundle>(key, (prev) =>
      prev ? { ...prev, availability: prev.availability.filter((r) => r.id !== id) } : prev,
    );
    startTransition(async () => {
      const { error } = await createClient().from("availability_blocks").delete().eq("id", id);
      if (error) {
        if (previous) qc.setQueryData(key, previous);
        toast.error("Could not remove that block.");
      }
    });
  }

  return (
    <section className={cardCls}>
      <h2 className="text-sm font-medium">Weekly availability</h2>

      <div className="grid gap-3 rounded-lg bg-surface-2 p-3 sm:grid-cols-[auto_1fr_auto_auto_auto] sm:items-end">
        <div role="radiogroup" aria-label="Block type" className="grid grid-cols-2 gap-1 rounded-lg bg-surface p-1 text-xs">
          {(["available", "busy"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={`min-h-11 sm:min-h-0 rounded-md px-3 py-2.5 sm:py-1.5 ${kind === k ? "bg-accent text-accent-fg" : ""}`}
            >
              {k === "available" ? "Available" : "Busy"}
            </button>
          ))}
        </div>
        <label className="grid gap-1 text-xs text-muted">
          Day
          <select value={day} onChange={(e) => setDay(Number(e.target.value))} className={inputCls}>
            {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => (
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
        <button onClick={add} disabled={saving} className="inline-flex h-11 sm:h-10 items-center justify-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg disabled:opacity-60">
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
              <p className="text-sm font-medium">{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d]}</p>
              {list.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <span className={`mr-2 inline-flex items-center gap-1.5 text-xs font-medium ${r.kind === "available" ? "text-success" : "text-danger"}`}>
                      <span className="size-1.5 rounded-full bg-current" />
                      {r.kind === "available" ? "Available" : "Busy"}
                    </span>
                    <span className="font-mono text-xs">{r.startTime}–{r.endTime}</span>
                    {r.label && <span className="text-muted"> · {r.label}</span>}
                    {r.source === "ai" && <span className="ml-2 text-[11px] text-muted">(from timetable scan)</span>}
                  </div>
                  <button onClick={() => remove(r.id)} aria-label="Remove block" className="grid size-11 sm:size-9 shrink-0 place-items-center rounded-lg hover:bg-surface-2">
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

const HostedList = memo(function HostedList({ userId, items }: { userId: string; items: HostedBooking[] }) {
  const qc = useQueryClient();
  const scheduleKey = queryKeys.schedule(userId);
  const bookingsKey = queryKeys.bookings(userId);
  const mutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await cancelConsultationAction(id);
      if (!res.ok) throw new Error(res.error);
      return res;
    },
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: scheduleKey });
      const previousSchedule = qc.getQueryData<ScheduleBundle>(scheduleKey);
      const previousBookings = qc.getQueryData<ConsultationItem[]>(bookingsKey);
      qc.setQueryData<ScheduleBundle>(scheduleKey, (prev) =>
        prev ? { ...prev, hosted: prev.hosted.filter((h) => h.id !== id) } : prev,
      );
      qc.setQueryData<ConsultationItem[]>(bookingsKey, (prev) =>
        prev?.map((c) => (c.id === id ? { ...c, status: "cancelled" } : c)),
      );
      return { previousSchedule, previousBookings };
    },
    onError: (error, _id, ctx) => {
      if (ctx?.previousSchedule) qc.setQueryData(scheduleKey, ctx.previousSchedule);
      if (ctx?.previousBookings) qc.setQueryData(bookingsKey, ctx.previousBookings);
      toast.error(error instanceof Error ? error.message : "Could not cancel this booking.");
    },
    onSuccess: () => toast.success("Booking cancelled."),
    onSettled: () => {},
  });

  function cancel(id: string) {
    if (mutation.isPending) return;
    if (!window.confirm("Cancel this booking? The slot will be released.")) return;
    mutation.mutate(id);
  }

  if (items.length === 0) {
    return <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted">No upcoming bookings.</p>;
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
            disabled={mutation.isPending && mutation.variables === b.id}
            className="mt-1 inline-flex h-11 sm:h-9 w-fit items-center rounded-lg border border-danger/40 px-3 text-xs font-medium text-danger disabled:opacity-60"
          >
            Cancel
          </button>
        </li>
      ))}
    </ul>
  );
});
