"use client";

import { memo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuCheck as Check, LuLoaderCircle as Loader2, LuX as X } from "react-icons/lu";
import { decideRequestAction, requestGroupByCodeAction } from "@/app/(app)/requests/actions";
import { LocalTime } from "@/components/ui/local-time";
import { queryKeys } from "@/lib/query/keys";
import type { RequestRow } from "@/lib/query/workspace";
import { useWorkspace } from "@/components/workspace/workspace-context";

// isFaculty true => inbox (decisions), false => sent requests + consultant code form.

const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

export type InboxRequest = RequestRow;

export function RequestInbox({ requests, isFaculty, profileId }: { requests: InboxRequest[]; isFaculty: boolean; profileId: string }) {
  return (
    <div className="grid gap-6">
      {!isFaculty && <ConsultantCodeForm profileId={profileId} />}
      {requests.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-xl border border-dashed border-border bg-surface p-10 text-center text-sm text-muted">
          <p className="font-serif text-lg font-medium text-fg">{isFaculty ? "No requests yet" : "No requests sent"}</p>
          <p>{isFaculty ? "Share the request page with students." : "You have not sent any requests yet."}</p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {requests.map((r) => (
            <RequestCard key={r.id} request={r} isFaculty={isFaculty} profileId={profileId} />
          ))}
        </ul>
      )}
    </div>
  );
}

const RequestCard = memo(function RequestCard({ request: r, isFaculty, profileId }: { request: InboxRequest; isFaculty: boolean; profileId: string }) {
  const qc = useQueryClient();
  const { navigate } = useWorkspace();
  const [note, setNote] = useState("");
  const status = r.status;

  const mutation = useMutation({
    mutationFn: async (accept: boolean) => {
      const res = await decideRequestAction(r.id, accept, note);
      if (!res.ok) throw new Error(res.error);
      return res;
    },
    onMutate: async (accept) => {
      const key = queryKeys.requests(profileId, "inbox");
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<InboxRequest[]>(key);
      qc.setQueryData<InboxRequest[]>(key, (old = []) =>
        old.map((x) => (x.id === r.id ? { ...x, status: accept ? "accepted" : "rejected", decisionNote: note } : x)),
      );
      return { previous };
    },
    onError: (error, _accept, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.requests(profileId, "inbox"), ctx.previous);
      toast.error(error instanceof Error ? error.message : "Could not update this request.");
    },
    onSuccess: (res, accept) => {
      qc.setQueryData<InboxRequest[]>(queryKeys.requests(profileId, "inbox"), (old = []) =>
        old.map((x) => (x.id === r.id ? { ...x, status: accept ? "accepted" : "rejected", groupId: res.groupId ?? x.groupId } : x)),
      );
      toast.success(accept ? "Accepted. The channel is ready." : "Request declined.");
    },
    onSettled: () => {},
  });

  function decide(accept: boolean) {
    if (mutation.isPending) return;
    mutation.mutate(accept);
  }
  const pending = mutation.isPending;

  const tone =
    status === "accepted" ? "text-success" : status === "rejected" ? "text-danger" : "text-warning";

  return (
    <li className="grid gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">
            {r.kind === "consultant_request" ? "Consultant request" : "Adviser request"} · {r.groupName || "Untitled group"}
          </p>
          <p className="truncate text-sm text-muted">
            {r.requesterName} · {r.requesterEmail}
          </p>
        </div>
        <span className={`inline-flex items-center gap-1.5 text-xs font-medium capitalize ${tone}`}>
          <span className="size-1.5 rounded-full bg-current" /> {status}
        </span>
      </div>

      {r.thesisTitle && <p className="text-sm">{r.thesisTitle}</p>}
      {r.abstract && <p className="line-clamp-3 whitespace-pre-wrap text-sm text-muted">{r.abstract}</p>}
      {r.members.length > 0 && <p className="text-xs text-muted">Members: {r.members.join(", ")}</p>}
      {r.decisionNote && <p className="text-xs text-muted">Note: {r.decisionNote}</p>}

      <p className="text-[11px] text-muted"><LocalTime value={r.createdAt} options={STAMP} /></p>

      {isFaculty && status === "pending" && (
        <div className="grid gap-2 border-t border-border pt-3">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="Optional note for the requester"
            className="h-11 sm:h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => decide(true)}
              disabled={pending}
              className="inline-flex h-11 sm:h-10 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg disabled:opacity-60"
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Accept
            </button>
            <button
              onClick={() => decide(false)}
              disabled={pending}
              className="inline-flex h-11 sm:h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-surface-2 transition-colors disabled:opacity-60"
            >
              <X className="size-4" /> Reject
            </button>
          </div>
        </div>
      )}

      {status === "accepted" && r.groupId && (
        <button
          type="button"
          onClick={() => navigate(`/groups/${r.groupId}`)}
          className="w-fit text-sm font-medium text-accent underline underline-offset-2"
        >
          Open channel
        </button>
      )}
    </li>
  );
});

function ConsultantCodeForm({ profileId }: { profileId: string }) {
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const mutation = useMutation({
    mutationFn: async () => {
      const res = await requestGroupByCodeAction(code, note);
      if (!res.ok) throw new Error(res.error);
      return res;
    },
    onSuccess: () => {
      setSent(true);
      setCode("");
      setNote("");
      toast.success("Request sent to the group's adviser.");
      qc.invalidateQueries({ queryKey: queryKeys.requests(profileId, "sent") });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not send the request."),
  });
  const pending = mutation.isPending;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    mutation.mutate();
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-border bg-surface p-4">
      <div>
        <h2 className="text-sm font-medium">Request to consult for a group</h2>
        <p className="text-xs text-muted">Ask the group&apos;s adviser for its consultant code, then enter it here.</p>
      </div>
      <input
        value={code}
        onChange={(e) => {
          setCode(e.target.value);
          setSent(false);
        }}
        placeholder="Group code"
        className="h-11 sm:h-10 rounded-lg border border-border bg-surface px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-ring"
        required
      />
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={3000}
        rows={2}
        placeholder="Optional message to the adviser"
        className="rounded-lg border border-border bg-surface p-3 text-sm outline-none focus:ring-2 focus:ring-ring"
      />
      <button
        disabled={pending || !code.trim()}
        className="inline-flex h-11 sm:h-10 items-center justify-center gap-2 rounded-lg bg-accent text-sm font-medium text-accent-fg disabled:opacity-50"
      >
        {pending && <Loader2 className="size-4 animate-spin" />} {sent ? "Sent" : "Send request"}
      </button>
    </form>
  );
}
