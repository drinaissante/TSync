"use client";

import { useState } from "react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";

/** Loaded on its own (inside a Suspense boundary) so the dashboard header renders immediately. */
export function AcceptingToggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    const next = !on;
    setBusy(true);
    const supabase = createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims.sub;
    if (!userId) {
      setBusy(false);
      toast.error("Sign in again to change availability.");
      return;
    }
    // Returning the row confirms the update applied. Row-level security can block it silently otherwise.
    const { data, error } = await supabase
      .from("profiles")
      .update({ accepting_requests: next })
      .eq("id", userId)
      .select("accepting_requests");
    setBusy(false);
    if (error || !data?.length) {
      toast.error(error?.message ? `Could not update availability: ${error.message}` : "Could not update availability.");
      return;
    }
    setOn(next);
    toast.success(next ? "You are now accepting requests." : "Requests are paused. You appear greyed out on the request page.");
  }

  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={toggle}
      disabled={busy}
      className="inline-flex h-10 items-center gap-3 rounded-full border border-border bg-surface px-4 text-sm disabled:opacity-60"
    >
      <span className={`relative inline-flex h-5 w-9 rounded-full transition-colors ${on ? "bg-success" : "bg-border"}`}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-white transition-transform ${on ? "translate-x-4" : "translate-x-0.5"}`} />
      </span>
      {on ? "Accepting requests" : "Not accepting requests"}
    </button>
  );
}
