"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuLoaderCircle as Loader2, LuSend as Send } from "react-icons/lu";
import { submitFacultyRoleRequestAction } from "@/app/(app)/dashboard/actions";
import { LocalTime } from "@/components/ui/local-time";
import { queryKeys } from "@/lib/query/keys";
import { CAPABILITY_LABEL, FACULTY_CAPABILITIES, type FacultyCapability } from "@/lib/types";
import {
  useFacultyCapabilitiesQuery,
  useFacultyRequestsQuery,
  type FacultyRequestRow,
} from "@/lib/query/workspace";
import {
  useFacultyCapabilitiesRealtime,
  useFacultyRequestsRealtime,
} from "@/lib/realtime/workspace-realtime";

const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

const STATUS_LABEL: Record<FacultyRequestRow["status"], string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
};

const STATUS_TONE: Record<FacultyRequestRow["status"], string> = {
  pending: "text-warning",
  approved: "text-success",
  rejected: "text-danger",
};

export function RoleRequestsCard({ profileId }: { profileId: string }) {
  const qc = useQueryClient();
  const reqKey = queryKeys.facultyRequests(profileId);

  const capsQ = useFacultyCapabilitiesQuery(profileId);
  const requestsQ = useFacultyRequestsQuery(profileId);
  useFacultyCapabilitiesRealtime(profileId);
  useFacultyRequestsRealtime(profileId);

  const [requestedRole, setRequestedRole] = useState<FacultyCapability>("adviser");
  const [note, setNote] = useState("");

  const caps = capsQ.data ?? [];
  const requests = requestsQ.data ?? [];
  const pendingRoles = new Set(requests.filter((r) => r.status === "pending").map((r) => r.requestedRole));
  const available = FACULTY_CAPABILITIES.filter((c) => !caps.includes(c) && !pendingRoles.has(c));
  const selectedRole = available.includes(requestedRole) ? requestedRole : available[0];

  const mutation = useMutation({
    mutationFn: async (vars: { requestedRole: FacultyCapability; note: string }) => {
      const res = await submitFacultyRoleRequestAction(vars);
      if (!res.ok) throw new Error(res.error);
      return res.request;
    },
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: reqKey });
      const previous = qc.getQueryData<FacultyRequestRow[]>(reqKey);
      const temp: FacultyRequestRow = {
        id: `temp-${crypto.randomUUID()}`,
        profileId,
        requestedRole: vars.requestedRole,
        status: "pending",
        note: vars.note,
        decisionNote: "",
        decidedAt: null,
        createdAt: new Date().toISOString(),
      };
      qc.setQueryData<FacultyRequestRow[]>(reqKey, (old = []) => [temp, ...old]);
      return { previous, tempId: temp.id };
    },
    onError: (error, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(reqKey, ctx.previous);
      toast.error(error instanceof Error ? error.message : "Could not submit the role request.");
    },
    onSuccess: (row, _vars, ctx) => {
      qc.setQueryData<FacultyRequestRow[]>(reqKey, (old = []) => {
        const withoutTemp = old.filter((r) => r.id !== ctx?.tempId);
        const exists = withoutTemp.some((r) => r.id === row.id);
        const merged = exists
          ? withoutTemp.map((r) => (r.id === row.id ? row : r))
          : [row, ...withoutTemp];
        return merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      });
      setNote("");
      toast.success("Role request submitted.");
    },
    onSettled: () => {},
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mutation.isPending || !selectedRole) return;
    mutation.mutate({ requestedRole: selectedRole, note: note.trim() });
  }

  return (
    <section aria-label="Faculty roles and requests" className="grid gap-4 rounded-xl border border-border bg-surface p-4 sm:p-5">
      <div>
        <h2 className="text-sm font-medium">Faculty roles</h2>
        <p className="mt-0.5 text-xs text-muted">
          Approved roles unlock advising, co-advising and consulting tools. A superadmin reviews each request.
        </p>
      </div>

      <div>
        <h3 className="text-xs font-medium text-muted">Approved roles</h3>
        {capsQ.isPending ? (
          <div className="skeleton mt-2 h-5 w-48" aria-hidden="true" />
        ) : capsQ.isError ? (
          <p className="mt-2 text-sm text-danger">Could not load your approved roles.</p>
        ) : caps.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No approved roles yet. Request a role below to unlock faculty tools.
          </p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {caps.map((cap) => (
              <li key={cap} className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                {CAPABILITY_LABEL[cap]}
              </li>
            ))}
          </ul>
        )}
      </div>

      {capsQ.data && available.length > 0 && (
        <form onSubmit={submit} className="grid gap-3 border-t border-border pt-4">
          <div className="grid gap-3 sm:grid-cols-[13rem_1fr]">
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Role to request</span>
              <select
                value={selectedRole ?? ""}
                onChange={(e) => setRequestedRole(e.target.value as FacultyCapability)}
                disabled={mutation.isPending}
                className="h-11 sm:h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
              >
                {available.map((cap) => (
                  <option key={cap} value={cap}>
                    {CAPABILITY_LABEL[cap]}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Note (optional)</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                disabled={mutation.isPending}
                placeholder="e.g. Department, research area, or why you need this role."
                className="h-11 sm:h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={mutation.isPending || !selectedRole}
              className="inline-flex h-11 sm:h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-60"
            >
              {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              Request role
            </button>
            <p className="text-xs text-muted">One pending request per role. A superadmin approves or rejects it.</p>
          </div>
        </form>
      )}

      {capsQ.data && available.length === 0 && FACULTY_CAPABILITIES.every((c) => caps.includes(c)) && (
        <p className="text-sm text-muted">All faculty roles are approved.</p>
      )}
      {capsQ.data && available.length === 0 && !FACULTY_CAPABILITIES.every((c) => caps.includes(c)) && (
        <p className="text-sm text-muted">You already have pending requests for the remaining roles.</p>
      )}

      <div className="border-t border-border pt-4">
        <h3 className="text-xs font-medium text-muted">Your requests</h3>
        {requestsQ.isPending ? (
          <div className="mt-2 grid gap-2" aria-hidden="true">
            <div className="skeleton h-12" />
            <div className="skeleton h-12" />
          </div>
        ) : requestsQ.isError ? (
          <p className="mt-2 text-sm text-danger">Could not load your role requests.</p>
        ) : requests.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No role requests yet. Submit one above to unlock adviser, co-adviser, or consultant tools.
          </p>
        ) : (
          <ul className="mt-2 grid gap-2">
            {requests.map((r) => (
              <li key={r.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm font-medium">{CAPABILITY_LABEL[r.requestedRole]}</p>
                  <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${STATUS_TONE[r.status]}`}>
                    <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                    {STATUS_LABEL[r.status]}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted">
                  Requested <LocalTime value={r.createdAt} options={STAMP} />
                  {r.decidedAt && (
                    <>
                      {" "}· decided <LocalTime value={r.decidedAt} options={STAMP} />
                    </>
                  )}
                </p>
                {r.note && <p className="mt-1 break-words text-sm text-muted">Note: {r.note}</p>}
                {r.decisionNote && <p className="mt-1 break-words text-sm">Superadmin: {r.decisionNote}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
