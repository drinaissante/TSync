"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

export type ChangeEventType = "INSERT" | "UPDATE" | "DELETE";
export type ChangePayload = {
  eventType: ChangeEventType;
  new: Record<string, unknown>;
  old: Record<string, unknown>;
  table: string;
};
export type RealtimeHandler = {
  table: string;
  event?: ChangeEventType | "*";
  /** PostgREST-style filter, e.g. `group_id=eq.<uuid>`. Omit to receive RLS-filtered rows. */
  filter?: string;
  onRow: (payload: ChangePayload) => void;
};

/**
 * Low-level realtime subscription. One channel per hook call, removed on unmount.
 * Handlers always see the latest closure through refs, so re-renders do not reconnect.
 */
export function useRealtimeHandlers(channelName: string, handlers: RealtimeHandler[]) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });
  const specKey = JSON.stringify(handlers.map((h) => ({ table: h.table, event: h.event ?? "*", filter: h.filter ?? null })));

  useEffect(() => {
    const initial = handlersRef.current;
    if (!initial.length) return;
    const supabase = createClient();
    const channel = supabase.channel(`${channelName}:${crypto.randomUUID()}`);
    for (const spec of JSON.parse(specKey) as { table: string; event: string; filter: string | null }[]) {
      channel.on(
        "postgres_changes",
        {
          event: spec.event as "INSERT" | "UPDATE" | "DELETE" | "*",
          schema: "public",
          table: spec.table,
          ...(spec.filter ? { filter: spec.filter } : {}),
        },
        (payload: { eventType?: string; new?: Record<string, unknown>; old?: Record<string, unknown> }) => {
          const match = handlersRef.current.find((h) => {
            if (h.table !== spec.table) return false;
            if ((h.event ?? "*") !== "*" && h.event !== payload.eventType) return false;
            return (h.filter ?? null) === spec.filter;
          });
          if (!match) return;
          match.onRow({
            eventType: (payload.eventType ?? "UPDATE") as ChangeEventType,
            new: payload.new ?? {},
            old: payload.old ?? {},
            table: spec.table,
          });
        },
      );
    }
    channel.subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [channelName, specKey]);
}
