"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { queryKeys } from "@/lib/query/keys";
import { useAcceptingQuery } from "@/lib/query/workspace";

export function AcceptingToggle({ profileId }: { profileId: string }) {
  const qc = useQueryClient();
  const key = queryKeys.profileBasics(profileId);
  const { data: on = true, isPending } = useAcceptingQuery(profileId);

  const mutation = useMutation({
    mutationFn: async (next: boolean) => {
      const { data, error } = await createClient()
        .from("profiles")
        .update({ accepting_requests: next })
        .eq("id", profileId)
        .select("accepting_requests");
      if (error || !data?.length) throw new Error(error?.message ?? "Could not update availability.");
      return data[0].accepting_requests as boolean;
    },
    onMutate: async (next) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<boolean>(key);
      qc.setQueryData<boolean>(key, next);
      return { previous };
    },
    onError: (error, _next, ctx) => {
      if (ctx?.previous !== undefined) qc.setQueryData(key, ctx.previous);
      toast.error(error instanceof Error ? `Could not update availability: ${error.message}` : "Could not update availability.");
    },
    onSuccess: (saved) => {
      qc.setQueryData<boolean>(key, saved);
      toast.success(saved ? "You are now accepting requests." : "Requests are paused. You appear greyed out on the request page.");
    },
    onSettled: () => {},
  });

  if (isPending) return <div className="skeleton h-10 w-48 rounded-full" aria-hidden="true" />;

  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => mutation.mutate(!on)}
      disabled={mutation.isPending}
      className="inline-flex h-11 sm:h-10 items-center gap-3 rounded-full border border-border bg-surface px-4 text-sm disabled:opacity-60"
    >
      <span className={`relative inline-flex h-5 w-9 rounded-full transition-colors ${on ? "bg-success" : "bg-border"}`}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-surface transition-transform ${on ? "translate-x-4" : "translate-x-0.5"}`} />
      </span>
      {on ? "Accepting requests" : "Not accepting requests"}
    </button>
  );
}
