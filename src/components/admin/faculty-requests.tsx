"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuCheck as Check, LuLoaderCircle as Loader2, LuX as X } from "react-icons/lu";
import { decideFacultyRoleRequestAction } from "@/app/(app)/admin/requests/actions";
import { LocalTime } from "@/components/ui/local-time";
import { queryKeys } from "@/lib/query/keys";
import { CAPABILITY_LABEL } from "@/lib/types";
import {
  useAdminFacultyRequestsQuery,
  type AdminFacultyRequestRow,
} from "@/lib/query/workspace";
import { useAdminFacultyRequestsRealtime } from "@/lib/realtime/workspace-realtime";

const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

const TABS = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
] as const;

type Tab = (typeof TABS)[number]["value"];

const EMPTY_TEXT: Record<Tab, string> = {
  pending: "No pending role requests.",
  approved: "No approved requests yet.",
  rejected: "No rejected requests yet.",
};

export function FacultyRequestsAdmin() {
  const q = useAdminFacultyRequestsQuery();
  useAdminFacultyRequestsRealtime();
  const [tab, setTab] = useState<Tab>("pending");
  const rows = q.data ?? [];
  const counts: Record<Tab, number> = { pending: 0, approved: 0, rejected: 0 };
  for (const r of rows) counts[r.status] += 1;

  const filtered = rows.filter((r) => r.status === tab);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter role requests">
        {TABS.map((t) => {
          const active = tab === t.value;
          return (
            <button
              key={t.value}
              type="button"
              aria-pressed={active}
              onClick={() => setTab(t.value)}
              className={`inline-flex h-11 sm:h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors ${
                active
                  ? "border-accent bg-accent text-accent-fg"
                  : "border-border bg-surface text-muted hover:bg-surface-2 hover:text-fg"
              }`}
            >
              {t.label}
              <span className="font-mono text-xs tabular-nums opacity-80">{counts[t.value]}</span>
            </button>
          );
        })}
      </div>

      {q.isPending ? (
        <div className="grid gap-2" aria-hidden="true">
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
        </div>
      ) : q.isError ? (
        <p role="alert" className="text-sm text-danger">Could not load faculty role requests. Try again in a moment.</p>
      ) : filtered.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-xl border border-dashed border-border bg-surface p-10 text-center text-sm text-muted">
          {EMPTY_TEXT[tab]}
        </div>
      ) : (
        <ul className="grid gap-3">
          {filtered.map((request) => (
            <RequestCard key={request.id} request={request} />
          ))}
        </ul>
      )}
    </div>
  );
}

function RequestCard({ request }: { request: AdminFacultyRequestRow }) {
  const qc = useQueryClient();
  const key = queryKeys.adminFacultyRequests;
  const [decisionNote, setDecisionNote] = useState("");
  const pending = request.status === "pending";

  const mutation = useMutation({
    mutationFn: async (approve: boolean) => {
      const res = await decideFacultyRoleRequestAction({
        requestId: request.id,
        approve,
        decisionNote: decisionNote.trim(),
      });
      if (!res.ok) throw new Error(res.error);
      return res.request;
    },
    onMutate: async (approve) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<AdminFacultyRequestRow[]>(key);
      const now = new Date().toISOString();
      qc.setQueryData<AdminFacultyRequestRow[]>(key, (old = []) =>
        old.map((r) =>
          r.id === request.id
            ? { ...r, status: approve ? "approved" : "rejected", decisionNote: decisionNote.trim(), decidedAt: now }
            : r,
        ),
      );
      return { previous };
    },
    onError: (error, _approve, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      toast.error(error instanceof Error ? error.message : "Could not update this request.");
    },
    onSuccess: (updated) => {
      qc.setQueryData<AdminFacultyRequestRow[]>(key, (old = []) =>
        old.map((r) =>
          r.id === updated.id
            ? {
                ...r,
                ...updated,
                requesterName: r.requesterName,
                requesterEmail: r.requesterEmail,
              }
            : r,
        ),
      );
      toast.success(updated.status === "approved" ? "Faculty role approved." : "Faculty role request rejected.");
    },
    onSettled: () => {},
  });

  const tone =
    request.status === "approved"
      ? "text-success"
      : request.status === "rejected"
        ? "text-danger"
        : "text-warning";

  return (
    <li className="grid gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words font-medium">{request.requesterName}</p>
          {request.requesterEmail && <p className="break-all text-sm text-muted">{request.requesterEmail}</p>}
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${tone}`}>
          <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
          {request.status === "approved" ? "Approved" : request.status === "rejected" ? "Rejected" : "Pending"}
        </span>
      </div>

      <p className="text-sm">
        <span className="text-muted">Requested role:</span>{" "}
        <span className="font-medium">{CAPABILITY_LABEL[request.requestedRole]}</span>
      </p>
      <p className="text-[11px] text-muted">
        Requested <LocalTime value={request.createdAt} options={STAMP} />
        {request.decidedAt && (
          <>
            {" "}· decided <LocalTime value={request.decidedAt} options={STAMP} />
          </>
        )}
      </p>
      {request.note && <p className="break-words rounded-lg bg-surface-2 p-3 text-sm">Note: {request.note}</p>}
      {!pending && request.decisionNote && (
        <p className="break-words text-sm text-muted">Decision note: {request.decisionNote}</p>
      )}

      {pending && (
        <div className="grid gap-2 border-t border-border pt-3">
          <label className="grid gap-1.5 text-sm">
            <span className="text-xs font-medium text-muted">Decision note (optional)</span>
            <input
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              maxLength={500}
              disabled={mutation.isPending}
              placeholder="Optional note for the faculty member"
              className="h-11 sm:h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => mutation.mutate(true)}
              disabled={mutation.isPending}
              className="inline-flex h-11 sm:h-10 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg disabled:opacity-60"
            >
              {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              Approve
            </button>
            <button
              type="button"
              onClick={() => mutation.mutate(false)}
              disabled={mutation.isPending}
              className="inline-flex h-11 sm:h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-surface-2 transition-colors disabled:opacity-60"
            >
              <X className="size-4" /> Reject
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
