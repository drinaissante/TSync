"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuCalendarClock as CalendarClock, LuLoaderCircle as Loader2, LuShieldAlert as ShieldAlert } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { bookConsultationAction } from "@/app/(app)/bookings/actions";
import type { ConsultationItem, GroupOption } from "@/lib/booking/types";
import { ROLE_LABEL, type Role } from "@/lib/types";
import { LocalTimeZone } from "@/components/ui/local-time";
import { queryKeys } from "@/lib/query/keys";
import { useRealtimeHandlers, type RealtimeHandler } from "@/lib/realtime/subscribe";
import { useWorkspace } from "@/components/workspace/workspace-context";

type Host = { host_id: string; host_name: string; host_role: Role; is_team: boolean };

export function BookingPanel({ groups, profileId }: { groups: GroupOption[]; profileId: string }) {
  const { navigate } = useWorkspace();
  const qc = useQueryClient();
  const [groupId, setGroupId] = useState(groups[0].id);
  const [hostId, setHostId] = useState("");
  const [duration, setDuration] = useState<30 | 45 | 60>(30);
  const [slot, setSlot] = useState("");
  const [mode, setMode] = useState<"face_to_face" | "online">("face_to_face");
  const [room, setRoom] = useState("");
  const [onlineChoice, setOnlineChoice] = useState<"paste" | "internal" | "">("");
  const [link, setLink] = useState("");

  const directory = useQuery({
    queryKey: queryKeys.directory(groupId),
    staleTime: 60_000,
    queryFn: async (): Promise<Host[]> => {
      const { data, error } = await createClient().rpc("booking_directory", { p_group_id: groupId });
      if (error) throw error;
      return (data ?? []) as Host[];
    },
  });

  const slots = useQuery({
    queryKey: queryKeys.slots(hostId, duration),
    enabled: !!hostId,
    staleTime: 60_000,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await createClient().rpc("booking_slots", { p_host: hostId, p_duration: duration });
      if (error) throw error;
      return (data ?? []) as string[];
    },
  });

  // Refresh the selected host's slots when they add availability or someone books/cancels.
  const slotHandlers = useMemo<RealtimeHandler[]>(
    () =>
      hostId
        ? [
            {
              table: "consultations",
              filter: `host_id=eq.${hostId}`,
              onRow: () => qc.invalidateQueries({ queryKey: ["slots", hostId] }),
            },
            {
              table: "availability_blocks",
              filter: `owner_id=eq.${hostId}`,
              onRow: () => qc.invalidateQueries({ queryKey: ["slots", hostId] }),
            },
          ]
        : [],
    [hostId, qc],
  );
  useRealtimeHandlers(`slots:${hostId || "none"}`, slotHandlers);

  const bookMutation = useMutation({
    mutationFn: async () => {
      const res = await bookConsultationAction({
        groupId,
        hostId,
        startsAt: slot,
        durationMin: duration,
        mode,
        room,
        onlineChoice: mode === "online" && onlineChoice ? onlineChoice : undefined,
        meetingLink: link,
      });
      if (!res.ok) throw new Error(res.error);
      return res;
    },
    onMutate: async () => {
      const key = queryKeys.bookings(profileId);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ConsultationItem[]>(key);
      const host = (directory.data ?? []).find((h) => h.host_id === hostId);
      const optimistic: ConsultationItem = {
        id: `temp-${crypto.randomUUID()}`,
        startsAt: slot,
        durationMin: duration,
        mode,
        room: mode === "face_to_face" ? room : null,
        meetingLink: mode === "online" && onlineChoice === "paste" ? link : null,
        linkSource: mode === "online" ? (onlineChoice === "internal" ? "internal" : onlineChoice === "paste" ? "pasted" : null) : null,
        joinCode: null,
        status: "booked",
        hostId,
        hostName: host?.host_name ?? "Host",
        requesterId: profileId,
        groupName: groups.find((g) => g.id === groupId)?.name ?? "Group",
      };
      qc.setQueryData<ConsultationItem[]>(key, (old = []) => [optimistic, ...old]);
      return { previous, tempId: optimistic.id };
    },
    onError: (error, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.bookings(profileId), ctx.previous);
      toast.error(error instanceof Error ? error.message : "Booking failed.");
      slots.refetch();
    },
    onSuccess: (res, _v, ctx) => {
      qc.setQueryData<ConsultationItem[]>(queryKeys.bookings(profileId), (old = []) => {
        const temp = old.find((c) => c.id === ctx?.tempId);
        const withoutTemp = old.filter((c) => c.id !== ctx?.tempId);
        if (!temp || withoutTemp.some((c) => c.id === res.consultationId)) return withoutTemp;
        return [{ ...temp, id: res.consultationId }, ...withoutTemp];
      });
      qc.invalidateQueries({ queryKey: ["slots"] });
      toast.success("Consultation booked.");
      navigate(`/bookings/${res.consultationId}`);
    },
    onSettled: () => {},
  });
  const pending = bookMutation.isPending;

  const { team, others } = useMemo(() => {
    const list = directory.data ?? [];
    return { team: list.filter((h) => h.is_team), others: list.filter((h) => !h.is_team) };
  }, [directory.data]);

  const slotsByDay = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of slots.data ?? []) {
      const key = new Date(s).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return [...map.entries()];
  }, [slots.data]);

  function changeGroup(id: string) {
    setGroupId(id);
    setHostId("");
    setSlot("");
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    bookMutation.mutate();
  }

  const canSubmit =
    !!hostId &&
    !!slot &&
    (mode === "face_to_face" ? room.trim().length > 0 : onlineChoice === "internal" || (onlineChoice === "paste" && link.trim().length > 0));

  return (
    <form onSubmit={submit} className="grid gap-6 rounded-xl border border-border bg-surface p-4 sm:p-6">
      {groups.length > 1 && (
        <Field label="Thesis group">
          <select value={groupId} onChange={(e) => changeGroup(e.target.value)} className={inputCls}>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </Field>
      )}

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Host</legend>
        {directory.isPending && <div className="skeleton h-14" />}
        {directory.data && (
          <div className="grid gap-4">
            {team.length > 0 && <HostGroup title="Your team" hosts={team} selected={hostId} onPick={setHostId} />}
            {others.length > 0 && <HostGroup title="All faculty" hosts={others} selected={hostId} onPick={setHostId} />}
          </div>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Duration">
          <select value={duration} onChange={(e) => { setDuration(Number(e.target.value) as 30 | 45 | 60); setSlot(""); }} className={inputCls}>
            <option value={30}>30 minutes</option>
            <option value={45}>45 minutes</option>
            <option value={60}>60 minutes</option>
          </select>
        </Field>
        <Field label="Time zone">
          <p className="h-11 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-sm text-muted"><LocalTimeZone /></p>
        </Field>
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Available times (next 14 days)</legend>
        {!hostId && <p className="text-sm text-muted">Pick a host to see free times.</p>}
        {hostId && slots.isPending && <div className="skeleton h-20" />}
        {hostId && slots.data && slotsByDay.length === 0 && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <CalendarClock className="size-4" /> No free times in the next 14 days. Try another host or duration.
          </p>
        )}
        <div className="grid gap-4">
          {slotsByDay.map(([day, times]) => (
            <div key={day}>
              <p className="mb-2 text-xs font-medium text-muted">{day}</p>
              <div className="flex flex-wrap gap-2">
                {times.map((t) => {
                  const label = new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
                  const active = slot === t;
                  return (
                    <button
                      type="button"
                      key={t}
                      aria-pressed={active}
                      onClick={() => setSlot(t)}
                      className={`h-11 sm:h-9 rounded-lg border px-3 text-sm transition-colors ${active ? "border-accent bg-accent text-accent-fg" : "border-border hover:bg-surface-2"}`}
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

      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-medium">Format</legend>
        <div role="radiogroup" className="grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-1 text-sm sm:w-80">
          {(["face_to_face", "online"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={`min-h-11 sm:min-h-0 rounded-md py-2.5 sm:py-1.5 ${mode === m ? "bg-accent text-accent-fg" : ""}`}
            >
              {m === "face_to_face" ? "Face-to-face" : "Online"}
            </button>
          ))}
        </div>

        {mode === "face_to_face" && (
          <Field label="Room or location">
            <input value={room} onChange={(e) => setRoom(e.target.value)} maxLength={120} placeholder="Room 302, Engineering Bldg." className={inputCls} />
          </Field>
        )}

        {mode === "online" && (
          <div className="grid gap-3">
            <p className="text-xs text-muted">Choose how the meeting link is provided. Nothing is created unless you pick an option.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <OptionCard
                active={onlineChoice === "paste"}
                onClick={() => setOnlineChoice("paste")}
                title="Paste a meeting link"
                body="Google Meet or Microsoft Teams. You create the meeting yourself."
              />
              <OptionCard
                active={onlineChoice === "internal"}
                onClick={() => setOnlineChoice("internal")}
                title="Auto-generate an internal code"
                body="Creates an in-app join page marked as auto-generated. No video call is created."
              />
            </div>
            {onlineChoice === "paste" && (
              <Field label="Meeting link">
                <input
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  type="url"
                  placeholder="https://meet.google.com/abc-defg-hij"
                  className={inputCls}
                />
              </Field>
            )}
            {onlineChoice === "internal" && (
              <p className="flex items-start gap-2 rounded-lg bg-warning/10 p-3 text-xs">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                This code is auto-generated by TSync. You will need to set up a call yourself if you need video.
              </p>
            )}
          </div>
        )}
      </fieldset>

      {!canSubmit && !pending && (
        <p className="text-xs text-muted">
          {!hostId
            ? "Pick a host to see free times."
            : !slot
              ? "Pick a free time."
              : mode === "face_to_face"
                ? "Enter a room or location."
                : onlineChoice === "paste"
                  ? "Paste a Google Meet or Microsoft Teams link."
                  : "Choose how the meeting link is provided."}
        </p>
      )}
      <button
        type="submit"
        disabled={!canSubmit || pending}
        className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent font-medium text-accent-fg disabled:opacity-50"
      >
        {pending && <Loader2 className="size-4 animate-spin" />} Book consultation
      </button>
    </form>
  );
}

const inputCls = "h-11 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

function HostGroup({ title, hosts, selected, onPick }: { title: string; hosts: Host[]; selected: string; onPick: (id: string) => void }) {
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium text-muted">{title}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {hosts.map((h) => {
          const active = selected === h.host_id;
          return (
            <button
              type="button"
              key={h.host_id}
              aria-pressed={active}
              onClick={() => onPick(h.host_id)}
              className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-left transition-colors ${
                active ? "border-accent ring-1 ring-accent" : "border-border hover:bg-surface-2"
              } ${h.is_team ? "bg-surface-2/60" : ""}`}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{h.host_name}</span>
                <span className="block text-xs text-muted">{ROLE_LABEL[h.host_role]}</span>
              </span>
              {h.is_team && <span className="shrink-0 text-xs font-medium text-accent">Team</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function OptionCard({ active, onClick, title, body }: { active: boolean; onClick: () => void; title: string; body: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`grid gap-1 rounded-xl border p-3 text-left transition-colors ${active ? "border-accent ring-1 ring-accent" : "border-border hover:bg-surface-2"}`}
    >
      <span className="text-sm font-medium">{title}</span>
      <span className="text-xs text-muted">{body}</span>
    </button>
  );
}
