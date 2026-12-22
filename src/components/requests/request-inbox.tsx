"use client";

import Link from "next/link";
import { memo, useState, useTransition } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuCheck as Check, LuInbox as Inbox, LuLoaderCircle as Loader2, LuX as X } from "react-icons/lu";
import { decideRequestAction, requestGroupByCodeAction } from "@/app/(app)/requests/actions";
import { LocalTime } from "@/components/ui/local-time";

const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

export type InboxRequest = {
  id: string;
  kind: "adviser_request" | "consultant_request";
  requesterName: string;
  requesterEmail: string;
  groupName: string;
  thesisTitle: string;
  abstract: string;
  members: string[];
  status: "pending" | "accepted" | "rejected";
  decisionNote: string;
  groupId: string | null;
  createdAt: string;
};

export function RequestInbox({ requests, isFaculty }: { requests: InboxRequest[]; isFaculty: boolean }) {
  return (
    <div className="grid gap-6">
      {!isFaculty && <ConsultantCodeForm />}
      {requests.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-xl border border-dashed border-border bg-surface p-10 text-center text-sm text-muted">
          <Inbox className="size-8" />
          <p>{isFaculty ? "No requests yet. Share the request page with students." : "You have not sent any requests yet."}</p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {requests.map((r) => (
            <RequestCard key={r.id} request={r} isFaculty={isFaculty} />
          ))}
        </ul>
      )}
    </div>
  );
}

const RequestCard = memo(function RequestCard({ request: r, isFaculty }: { request: InboxRequest; isFaculty: boolean }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [local, setLocal] = useState<InboxRequest["status"] | null>(null);
  const status = local ?? r.status;

  function decide(accept: boolean) {
    startTransition(async () => {
      const res = await decideRequestAction(r.id, accept, note);
      if (res.ok) {
        setLocal(accept ? "accepted" : "rejected");
        toast.success(accept ? "Accepted. The channel is ready." : "Request declined.");
        qc.invalidateQueries({ queryKey: ["requests"] });
        if (accept) qc.invalidateQueries({ queryKey: ["groups-list"] });
      } else {
        toast.error(res.error);
      }
    });
  }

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
            className="h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => decide(true)}
              disabled={pending}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg disabled:opacity-60"
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Accept
            </button>
            <button
              onClick={() => decide(false)}
              disabled={pending}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-surface-2 transition-colors disabled:opacity-60"
            >
              <X className="size-4" /> Reject
            </button>
          </div>
        </div>
      )}

      {status === "accepted" && r.groupId && (
        <Link href={`/groups/${r.groupId}`} className="text-sm font-medium text-accent underline underline-offset-2">
          Open channel
        </Link>
      )}
    </li>
  );
});

function ConsultantCodeForm() {
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [sent, setSent] = useState(false);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await requestGroupByCodeAction(code, note);
      if (res.ok) {
        setSent(true);
        setCode("");
        setNote("");
        toast.success("Request sent to the group's adviser.");
        qc.invalidateQueries({ queryKey: ["requests"] });
      } else toast.error(res.error);
    });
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
        className="h-10 rounded-lg border border-border bg-surface px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-ring"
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
        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-accent text-sm font-medium text-accent-fg disabled:opacity-50"
      >
        {pending && <Loader2 className="size-4 animate-spin" />} {sent ? "Sent" : "Send request"}
      </button>
    </form>
  );
}
