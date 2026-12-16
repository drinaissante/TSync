"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

export type RealtimeSpec = {
  table: string;
  event?: "INSERT" | "UPDATE" | "DELETE" | "*";
  /** PostgREST-style filter, for example `group_id=eq.<uuid>`. Omit to receive RLS-filtered rows. */
  filter?: string;
};

/**
 * Subscribes to Supabase Realtime postgres_changes for the mounted component and calls
 * `onChange` (debounced) whenever a matching row changes. Events respect RLS.
 * The channel is removed on unmount. One websocket is shared by all hooks via the browser client.
 */
export function useRealtimeSubscriptions(
  channelName: string,
  specs: RealtimeSpec[],
  onChange: () => void,
  debounceMs = 250,
) {
  const changeRef = useRef(onChange);
  useEffect(() => {
    changeRef.current = onChange;
  });

  const specKey = JSON.stringify(specs);

  useEffect(() => {
    const parsed = JSON.parse(specKey) as RealtimeSpec[];
    if (parsed.length === 0) return;

    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const fire = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => changeRef.current(), debounceMs);
    };

    // Unique name per mount: React strict mode mounts effects twice in development.
    const channel = supabase.channel(`${channelName}:${crypto.randomUUID()}`);
    for (const spec of parsed) {
      channel.on(
        "postgres_changes",
        {
          event: spec.event ?? "*",
          schema: "public",
          table: spec.table,
          ...(spec.filter ? { filter: spec.filter } : {}),
        },
        fire,
      );
    }
    channel.subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [channelName, specKey, debounceMs]);
}
