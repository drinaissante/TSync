"use client";

import { LocalTime } from "@/components/ui/local-time";
import type { ChannelMember, ChannelRow, PaperBundle } from "@/lib/query/channels";

/**
 * Print-only summary rendered from the channel and paper caches. Kept in normal
 * flow but hidden on screen (`hidden print:block`) so "Export summary" can call
 * window.print() with no server round trip.
 */
export function DefenseDossier({
  group,
  members,
  consultants,
  paper,
}: {
  group: ChannelRow;
  members: ChannelMember[];
  consultants: string[];
  paper: PaperBundle | undefined;
}) {
  const versions = paper?.versions ?? [];
  const latest = versions[0];
  const latestReceipt = paper?.receipts[0];
  const checked = !!latest?.submittedAt;

  const checks = [
    { label: "Thesis title recorded", ok: !!group.thesis_title?.trim() },
    { label: "Paper uploaded to the channel", ok: !!latest },
    { label: "Latest version submitted for review", ok: checked },
    { label: "Adviser or co-adviser viewed the latest version", ok: checked && !!latestReceipt },
    {
      label: "All listed group members have joined",
      ok: members.length > 0 && (group.pending_member_names ?? []).length === 0,
    },
  ];

  return (
    <section aria-label="Defense readiness summary" className="hidden print:block">
      <div className="border-b-2 border-fg pb-3">
        <p className="text-xs text-muted">Defense readiness summary</p>
        <h2 className="mt-1 break-words font-serif text-3xl font-medium">{group.name}</h2>
        <p className="mt-1 break-words text-sm text-muted">{group.thesis_title || "Thesis title not set"}</p>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-8">
        <div>
          <h3 className="font-serif text-lg font-medium">Readiness checklist</h3>
          <ul className="mt-2 grid gap-1.5 text-sm">
            {checks.map((c) => (
              <li key={c.label} className="flex items-start gap-2">
                <span className={c.ok ? "text-success" : "text-warning"} aria-hidden="true">
                  {c.ok ? "✓" : "○"}
                </span>
                <span>
                  {c.label} <span className="text-muted">— {c.ok ? "ready" : "pending"}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="font-serif text-lg font-medium">Members</h3>
          {members.length === 0 && <p className="mt-2 text-sm text-muted">No joined members yet.</p>}
          <ul className="mt-2 grid gap-1 text-sm">
            {members.map((m) => (
              <li key={m.id} className="flex items-baseline justify-between gap-3">
                <span className="break-words">{m.name}</span>
                <span className="shrink-0 text-xs text-muted">
                  {m.subRole === "leader" ? "Leader" : "Member"}
                </span>
              </li>
            ))}
            {(group.pending_member_names ?? []).map((name) => (
              <li key={`pending-${name}`} className="flex items-baseline justify-between gap-3 text-muted">
                <span className="break-words">{name}</span>
                <span className="shrink-0 text-xs">Not joined</span>
              </li>
            ))}
          </ul>
          {consultants.length > 0 && (
            <p className="mt-3 text-xs text-muted">Consultant: {consultants.join(", ")}</p>
          )}
        </div>
      </div>

      <div className="mt-6">
        <h3 className="font-serif text-lg font-medium">Pinned paper</h3>
        {latest ? (
          <>
            <dl className="mt-2 grid grid-cols-2 gap-x-8 gap-y-2 text-sm">
              <div className="flex justify-between gap-3 border-b border-border py-1">
                <dt className="text-muted">Version</dt>
                <dd className="font-mono">v{latest.versionNo}</dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-border py-1">
                <dt className="text-muted">Uploaded</dt>
                <dd>
                  <LocalTime value={latest.createdAt} kind="date" />
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-border py-1">
                <dt className="text-muted">Source</dt>
                <dd>{latest.kind === "file" ? "Uploaded file" : "Pasted link"}</dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-border py-1">
                <dt className="text-muted">Review status</dt>
                <dd>
                  {!latest.submittedAt
                    ? "Draft — not submitted"
                    : latestReceipt
                      ? `Viewed by ${latestReceipt.viewerName}`
                      : "Submitted — unreviewed"}
                </dd>
              </div>
            </dl>
            {latest.changeSummary && (
              <p className="mt-3 break-words text-sm">
                <span className="font-medium">Latest change summary:</span> {latest.changeSummary}
              </p>
            )}
            {latest.notes && (
              <p className="mt-1 break-words text-sm text-muted">
                <span className="font-medium">Notes:</span> {latest.notes}
              </p>
            )}
          </>
        ) : (
          <p className="mt-2 text-sm text-muted">No paper uploaded yet.</p>
        )}
      </div>

      {versions.length > 0 && (
        <div className="mt-6">
          <h3 className="font-serif text-lg font-medium">Version history</h3>
          <table className="mt-2 w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-fg">
                <th className="py-1 pr-3 font-medium">Version</th>
                <th className="py-1 pr-3 font-medium">Created</th>
                <th className="py-1 pr-3 font-medium">Uploaded by</th>
                <th className="py-1 font-medium">Change summary</th>
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr key={v.id} className="border-b border-border align-top">
                  <td className="whitespace-nowrap py-1.5 pr-3 font-mono">v{v.versionNo}</td>
                  <td className="whitespace-nowrap py-1.5 pr-3">
                    <LocalTime value={v.createdAt} kind="date" />
                  </td>
                  <td className="py-1.5 pr-3">{v.uploadedBy}</td>
                  <td className="break-words py-1.5">
                    {v.changeSummary || v.notes || "—"}
                    {!v.submittedAt && <span className="text-muted"> · Draft</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
