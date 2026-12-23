"use client";

import { memo, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuArrowLeft as ArrowLeft, LuCalendarClock as CalendarClock, LuDownload as Download, LuLoaderCircle as Loader2, LuMapPin as MapPin, LuSend as Send, LuVideo as Video, LuX as X } from "react-icons/lu";
import { addConsultationNoteAction, cancelConsultationAction, rescheduleConsultationAction } from "@/app/(app)/bookings/actions";
import { createClient } from "@/lib/supabase/client";
import { downloadConsultationIcs } from "@/lib/booking/ics";
import type { ConsultationItem } from "@/lib/booking/types";
import { LocalTime } from "@/components/ui/local-time";
import { useNow } from "@/lib/hooks/use-now";
import { queryKeys } from "@/lib/query/keys";
import type { NoteRow } from "@/lib/query/workspace";
import { useNotesQuery } from "@/lib/query/workspace";
import { useConsultationDetailRealtime } from "@/lib/realtime/workspace-realtime";
import { useWorkspace } from "@/components/workspace/workspace-context";

const WHEN: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

export type NoteItem = NoteRow;

type Props = {
  item: ConsultationItem;
  viewerId: string;
  viewerName: string;
  isInternalPage?: boolean;
};

export function ConsultationDetail({ item, viewerId, viewerName, isInternalPage }: Props) {
  const qc = useQueryClient();
  const { navigate } = useWorkspace();
  const [optimisticCancelled, setOptimisticCancelled] = useState(false);
  const cancelled = optimisticCancelled || item.status === "cancelled";
  useConsultationDetailRealtime(item.id);

  const now = useNow();
  const isUpcoming = now > 0 && new Date(item.startsAt).getTime() > now;
  const canCancel = !cancelled && isUpcoming;
  const canReschedule = canCancel && (viewerId === item.hostId || viewerId === item.requesterId);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [newDuration, setNewDuration] = useState<30 | 45 | 60>(
    item.durationMin === 45 || item.durationMin === 60 ? item.durationMin : 30,
  );
  const [newSlot, setNewSlot] = useState("");
  const [reason, setReason] = useState("");

  const slotsQuery = useQuery({
    queryKey: queryKeys.slots(item.hostId, newDuration),
    enabled: rescheduleOpen && canReschedule,
    staleTime: 30_000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await createClient().rpc("booking_slots", {
        p_host: item.hostId,
        p_duration: newDuration,
      });
      if (error) throw error;
      return (data ?? []) as string[];
    },
  });

  const slotsByDay = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of slotsQuery.data ?? []) {
      const key = new Date(s).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return [...map.entries()];
  }, [slotsQuery.data]);

  const rescheduleMutation = useMutation({
    mutationFn: async (vars: { startsAt: string; durationMin: 30 | 45 | 60; reason: string }) => {
      const res = await rescheduleConsultationAction({ consultationId: item.id, ...vars });
      if (!res.ok) throw new Error(res.error);
      return res.consultation;
    },
    onMutate: async (vars) => {
      const key = queryKeys.booking(item.id);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ConsultationItem | null>(key);
      qc.setQueryData<ConsultationItem | null>(key, (old) =>
        old ? { ...old, startsAt: vars.startsAt, durationMin: vars.durationMin } : old,
      );
      return { previous };
    },
    onError: (error, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.booking(item.id), ctx.previous);
      toast.error(error instanceof Error ? error.message : "Could not reschedule this consultation.");
    },
    onSuccess: (updated) => {
      qc.setQueryData<ConsultationItem | null>(queryKeys.booking(item.id), (old) =>
        old ? { ...old, startsAt: updated.startsAt, durationMin: updated.durationMin, status: updated.status } : old,
      );
      qc.setQueryData<ConsultationItem[]>(queryKeys.bookings(viewerId), (old = []) =>
        old.map((c) =>
          c.id === item.id ? { ...c, startsAt: updated.startsAt, durationMin: updated.durationMin, status: updated.status } : c,
        ),
      );
      qc.invalidateQueries({ queryKey: ["slots", item.hostId] });
      setRescheduleOpen(false);
      setNewSlot("");
      setReason("");
      toast.success("Consultation rescheduled.");
    },
    onSettled: () => {},
  });

  function submitReschedule(e: React.FormEvent) {
    e.preventDefault();
    if (!newSlot || rescheduleMutation.isPending) return;
    rescheduleMutation.mutate({ startsAt: newSlot, durationMin: newDuration, reason: reason.trim() });
  }

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const res = await cancelConsultationAction(item.id);
      if (!res.ok) throw new Error(res.error);
      return res;
    },
    onMutate: async () => {
      const key = queryKeys.booking(item.id);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ConsultationItem | null>(key);
      setOptimisticCancelled(true);
      return { previous };
    },
    onError: (error, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.booking(item.id), ctx.previous);
      setOptimisticCancelled(false);
      toast.error(error instanceof Error ? error.message : "Could not cancel this consultation.");
    },
    onSuccess: () => toast.success("Consultation cancelled."),
    onSettled: () => {},
  });

  function cancel() {
    if (cancelMutation.isPending) return;
    if (!window.confirm("Cancel this consultation? The slot will be released.")) return;
    cancelMutation.mutate();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      <section className="grid content-start gap-4 rounded-xl border border-border bg-surface p-5">
        <button
          type="button"
          onClick={() => navigate("/bookings")}
          className="inline-flex h-11 sm:h-10 w-fit items-center gap-1 text-sm text-muted hover:text-fg transition-colors"
        >
          <ArrowLeft className="size-4" /> All consultations
        </button>
        <div>
          <p className="text-sm text-muted">{item.groupName}</p>
          <h1 className={`mt-1 text-xl sm:text-2xl font-medium tracking-tight break-words ${cancelled ? "line-through opacity-70" : ""}`}>
            Consultation with {item.hostName}
          </h1>
          {cancelled && <p className="mt-1 text-sm text-danger">This consultation was cancelled.</p>}
        </div>

        <dl className="grid gap-3 text-sm">
          <div className="flex items-center gap-2">
            <CalendarClock className="size-4 text-muted" />
            <dd><LocalTime value={item.startsAt} options={WHEN} /> · {item.durationMin} min</dd>
          </div>
          <div className="flex items-start gap-2">
            {item.mode === "face_to_face" ? <MapPin className="mt-0.5 size-4 text-muted" /> : <Video className="mt-0.5 size-4 text-muted" />}
            <dd className="min-w-0">
              {item.mode === "face_to_face" ? (
                <>Face-to-face · <span className="font-medium">{item.room}</span></>
              ) : item.linkSource === "internal" ? (
                <>
                  <span className="font-medium">Auto-generated join code</span>
                  <span className="mt-1 block font-mono text-xs break-all">{item.joinCode}</span>
                  <span className="mt-1 block text-xs text-muted">
                    Generated by TSync. This page has no video call. Set one up separately if you need one.
                  </span>
                </>
              ) : (
                <>
                  <span className="font-medium">Online meeting</span>
                  {item.meetingLink && (
                    <a
                      href={item.meetingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 block break-all text-accent underline underline-offset-2"
                    >
                      Open meeting link
                    </a>
                  )}
                </>
              )}
            </dd>
          </div>
        </dl>

        {isInternalPage && (
          <p className="rounded-lg bg-surface-2 p-3 text-xs text-muted">
            Internal join page. Visible only to the requester, the host, and your group&apos;s staff.
          </p>
        )}

        {(canReschedule || canCancel || !cancelled) && (
          <div className="mt-2 grid gap-3">
            <div className="flex flex-wrap gap-2">
              {!cancelled && (
                <button
                  type="button"
                  onClick={() => downloadConsultationIcs(item)}
                  className="inline-flex h-11 sm:h-10 w-fit items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium hover:bg-surface-2 transition-colors"
                >
                  <Download className="size-4" /> Add to calendar (.ics)
                </button>
              )}
              {canReschedule && !rescheduleOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setRescheduleOpen(true);
                    setNewSlot("");
                  }}
                  className="inline-flex h-11 sm:h-10 w-fit items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium hover:bg-surface-2 transition-colors"
                >
                  <CalendarClock className="size-4" /> Reschedule
                </button>
              )}
            </div>

            {canReschedule && rescheduleOpen && (
              <form onSubmit={submitReschedule} className="grid gap-4 rounded-xl border border-border bg-surface-2/50 p-3 sm:p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-medium">Reschedule consultation</h2>
                    <p className="mt-0.5 text-xs text-muted">Pick a new free time. A note is added to the thread automatically.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRescheduleOpen(false)}
                    aria-label="Close reschedule"
                    className="grid size-11 sm:size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium">Duration</span>
                  <select
                    value={newDuration}
                    onChange={(e) => {
                      setNewDuration(Number(e.target.value) as 30 | 45 | 60);
                      setNewSlot("");
                    }}
                    className="h-11 sm:h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value={30}>30 minutes</option>
                    <option value={45}>45 minutes</option>
                    <option value={60}>60 minutes</option>
                  </select>
                </label>

                <fieldset className="grid gap-2">
                  <legend className="text-sm font-medium">Available times (next 14 days)</legend>
                  {slotsQuery.isPending && <div className="skeleton h-20" />}
                  {slotsQuery.isError && (
                    <p role="alert" className="text-sm text-danger">Could not load available times. Try again in a moment.</p>
                  )}
                  {slotsQuery.data && slotsByDay.length === 0 && (
                    <p className="flex items-center gap-2 text-sm text-muted">
                      <CalendarClock className="size-4" /> No free times for this duration. Try another duration.
                    </p>
                  )}
                  <div className="grid gap-3">
                    {slotsByDay.map(([day, times]) => (
                      <div key={day}>
                        <p className="mb-1.5 text-xs font-medium text-muted">{day}</p>
                        <div className="flex flex-wrap gap-2">
                          {times.map((t) => {
                            const label = new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
                            const active = newSlot === t;
                            return (
                              <button
                                type="button"
                                key={t}
                                aria-pressed={active}
                                onClick={() => setNewSlot(t)}
                                className={`h-11 sm:h-9 rounded-lg border px-3 text-sm transition-colors ${
                                  active ? "border-accent bg-accent text-accent-fg" : "border-border hover:bg-surface-2"
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </fieldset>

                <label className="grid gap-1.5 text-sm">
                  <span className="font-medium">Reason (optional)</span>
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={240}
                    rows={2}
                    placeholder="e.g. Adviser conflict; moved to the next free slot."
                    className="rounded-lg border border-border bg-surface p-3 text-sm outline-none focus:ring-2 focus:ring-ring"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={!newSlot || rescheduleMutation.isPending}
                    className="inline-flex h-11 sm:h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-50"
                  >
                    {rescheduleMutation.isPending && <Loader2 className="size-4 animate-spin" />} Confirm reschedule
                  </button>
                  {!newSlot && <p className="text-xs text-muted">Pick a free time first.</p>}
                </div>
              </form>
            )}

            {canCancel && (
              <button
                onClick={cancel}
                disabled={cancelMutation.isPending}
                className="inline-flex h-11 sm:h-10 w-fit items-center gap-2 rounded-lg border border-danger/40 px-4 text-sm font-medium text-danger disabled:opacity-60"
              >
                {cancelMutation.isPending && <Loader2 className="size-4 animate-spin" />} Cancel consultation
              </button>
            )}
          </div>
        )}
      </section>

      <NotesThread consultationId={item.id} viewerId={viewerId} viewerName={viewerName} readOnly={cancelled} />
    </div>
  );
}

const NotesThread = memo(function NotesThread({
  consultationId,
  viewerId,
  viewerName,
  readOnly,
}: {
  consultationId: string;
  viewerId: string;
  viewerName: string;
  readOnly: boolean;
}) {
  const { data: notes = [], isPending, isError } = useNotesQuery(consultationId);

  return (
    <section aria-label="Meeting notes" className="flex min-h-[24rem] flex-col rounded-xl border border-border bg-surface">
      <header className="border-b border-border px-4 py-3 text-sm font-medium">Meeting notes</header>
      <div className="flex-1 space-y-3 overflow-y-auto p-4 max-h-[60vh]">
        {isPending && <div className="skeleton h-16 w-2/3" />}
        {isError && <p className="text-sm text-danger">Could not load notes.</p>}
        {!isPending && !isError && notes.length === 0 && (
          <p className="py-8 text-center text-sm text-muted">No notes yet. Add agenda items or outcomes below.</p>
        )}
        {notes.map((n) => (
          <article key={n.id} className={`flex flex-col gap-1 ${n.authorId === viewerId ? "items-end" : "items-start"}`}>
            <p className="text-[11px] text-muted">
              {n.authorId === viewerId ? "You" : n.authorName} · <LocalTime value={n.createdAt} options={STAMP} />
            </p>
            <p
              className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
                n.authorId === viewerId ? "bg-accent text-accent-fg" : "bg-surface-2"
              } ${n.id.startsWith("temp-") ? "opacity-60" : ""}`}
            >
              {n.body}
            </p>
          </article>
        ))}
      </div>
      {readOnly ? (
        <p className="border-t border-border p-3 text-xs text-muted">Notes are closed for cancelled consultations.</p>
      ) : (
        <NoteComposer consultationId={consultationId} viewerId={viewerId} viewerName={viewerName} />
      )}
    </section>
  );
});

const NoteComposer = memo(function NoteComposer({
  consultationId,
  viewerId,
  viewerName,
}: {
  consultationId: string;
  viewerId: string;
  viewerName: string;
}) {
  const [text, setText] = useState("");
  const qc = useQueryClient();
  const key = queryKeys.notes(consultationId);

  const mutation = useMutation({
    mutationFn: async ({ body }: { body: string; tempId: string }) => {
      const res = await addConsultationNoteAction(consultationId, body);
      if (!res.ok) throw new Error(res.error);
      return res;
    },
    onMutate: async ({ body, tempId }) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<NoteRow[]>(key);
      const optimistic: NoteRow = {
        id: tempId,
        body,
        createdAt: new Date().toISOString(),
        authorId: viewerId,
        authorName: viewerName,
      };
      qc.setQueryData<NoteRow[]>(key, (old = []) => [...old, optimistic]);
      setText("");
      return { previous, tempId };
    },
    onError: (error, vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      setText(vars.body);
      toast.error(error instanceof Error ? error.message : "The note could not be saved.");
    },
    onSuccess: (res, _vars, ctx) => {
      const note = res.note;
      qc.setQueryData<NoteRow[]>(key, (old = []) =>
        old.map((n) => (n.id === ctx?.tempId && note ? { ...n, id: note.id, createdAt: note.createdAt } : n)),
      );
    },
    onSettled: () => {},
  });

  function send() {
    const body = text.trim();
    if (!body || mutation.isPending) return;
    mutation.mutate({ body, tempId: `temp-${crypto.randomUUID()}` });
  }

  return (
    <form
      className="flex items-end gap-2 border-t border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label className="sr-only" htmlFor="note-input">Add a note</label>
      <textarea
        id="note-input"
        value={text}
        maxLength={2000}
        rows={1}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
        placeholder="Add a note…"
        className="max-h-32 min-h-11 sm:min-h-10 flex-1 resize-none rounded-lg border border-border bg-bg p-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
      />
      <button
        type="submit"
        disabled={mutation.isPending || !text.trim()}
        aria-label="Save note"
        className="grid size-11 sm:size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-fg disabled:opacity-50"
      >
        {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
      </button>
    </form>
  );
});
