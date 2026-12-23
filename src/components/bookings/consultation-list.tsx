"use client";

import { memo, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuDownload as Download, LuLoaderCircle as Loader2, LuMapPin as MapPin, LuVideo as Video } from "react-icons/lu";
import { downloadConsultationIcs } from "@/lib/booking/ics";
import { cancelConsultationAction } from "@/app/(app)/bookings/actions";
import type { ConsultationItem } from "@/lib/booking/types";
import { LocalTime } from "@/components/ui/local-time";
import { useNow } from "@/lib/hooks/use-now";
import { queryKeys } from "@/lib/query/keys";
import { useWorkspace } from "@/components/workspace/workspace-context";

const WHEN: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };

export function ConsultationList({ items, viewerId }: { items: ConsultationItem[]; viewerId: string }) {
  const now = useNow();
  const { upcoming, past } = useMemo(() => {
    const up: ConsultationItem[] = [];
    const pa: ConsultationItem[] = [];
    for (const i of items) {
      const endsAt = new Date(i.startsAt).getTime() + i.durationMin * 60_000;
      if (i.status === "booked" && endsAt >= now) up.push(i);
      else pa.push(i);
    }
    up.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return { upcoming: up, past: pa };
  }, [items, now]);

  if (items.length === 0) {
    return (
      <div className="grid place-items-center gap-2 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
        <p>No consultations yet.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <Section title="Upcoming" empty="Nothing booked.">
        {upcoming.map((i) => (
          <Row key={i.id} item={i} viewerId={viewerId} />
        ))}
      </Section>
      {past.length > 0 && (
        <Section title="Past or cancelled">
          {past.map((i) => (
            <Row key={i.id} item={i} viewerId={viewerId} />
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, empty, children }: { title: string; empty?: string; children: React.ReactNode }) {
  const count = Array.isArray(children) ? children.length : children ? 1 : 0;
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-medium text-muted">{title}</h3>
      {count === 0 && empty ? <p className="text-sm text-muted">{empty}</p> : <ul className="grid gap-2">{children}</ul>}
    </section>
  );
}

const Row = memo(function Row({ item, viewerId }: { item: ConsultationItem; viewerId: string }) {
  const qc = useQueryClient();
  const { navigate } = useWorkspace();
  const [cancelled, setCancelled] = useState(item.status === "cancelled");
  const now = useNow();
  const isHost = item.hostId === viewerId;
  const canCancel = now > 0 && !cancelled && new Date(item.startsAt).getTime() > now;

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const res = await cancelConsultationAction(item.id);
      if (!res.ok) throw new Error(res.error);
      return res;
    },
    onMutate: async () => {
      const key = queryKeys.bookings(viewerId);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ConsultationItem[]>(key);
      qc.setQueryData<ConsultationItem[]>(key, (old = []) =>
        old.map((x) => (x.id === item.id ? { ...x, status: "cancelled" } : x)),
      );
      setCancelled(true);
      return { previous };
    },
    onError: (error, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.bookings(viewerId), ctx.previous);
      setCancelled(false);
      toast.error(error instanceof Error ? error.message : "Could not cancel this consultation.");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["slots"] });
      toast.success("Consultation cancelled.");
    },
    onSettled: () => {},
  });
  const pending = cancelMutation.isPending;

  function cancel() {
    if (pending) return;
    if (!window.confirm("Cancel this consultation? The slot will be released.")) return;
    cancelMutation.mutate();
  }

  return (
    <li className={`grid gap-2 rounded-xl border border-border bg-surface p-3 ${cancelled ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={`text-sm font-medium ${cancelled ? "line-through" : ""}`}>
            <LocalTime value={item.startsAt} options={WHEN} />
          </p>
          <p className="truncate text-xs text-muted">
            {item.groupName} · with {item.hostName} {isHost ? "(you host)" : ""}
          </p>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-muted">
          {cancelled ? "Cancelled" : `${item.durationMin} min`}
        </span>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted">
        {item.mode === "face_to_face" ? <MapPin className="size-3.5" /> : <Video className="size-3.5" />}
        {item.mode === "face_to_face"
          ? item.room
          : item.linkSource === "internal"
            ? "Online · auto-generated code"
            : "Online · your meeting link"}
      </p>
      <div className="flex flex-wrap gap-2.5 text-sm">
        <button
          type="button"
          onClick={() => navigate(`/bookings/${item.id}`)}
          className="inline-flex h-11 sm:h-9 items-center rounded-lg border border-border px-3 text-xs font-medium hover:bg-surface-2 transition-colors"
        >
          Open · notes
        </button>
        {!cancelled && (
          <button
            type="button"
            onClick={() => downloadConsultationIcs(item)}
            className="inline-flex h-11 sm:h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium hover:bg-surface-2 transition-colors"
            title="Download .ics for your calendar"
          >
            <Download className="size-3.5" /> Calendar
          </button>
        )}
        {canCancel && (
          <button
            onClick={cancel}
            disabled={pending}
            className="inline-flex h-11 sm:h-9 items-center gap-1 rounded-lg border border-danger/40 px-3 text-xs font-medium text-danger disabled:opacity-60"
          >
            {pending && <Loader2 className="size-3 animate-spin" />} Cancel
          </button>
        )}
      </div>
    </li>
  );
});
