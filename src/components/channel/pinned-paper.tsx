"use client";

import { memo, useState, useTransition } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LuExternalLink as ExternalLink, LuLoaderCircle as Loader2, LuUpload as Upload, LuHistory as History } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { addPaperVersionAction } from "@/app/(app)/groups/[id]/actions";
import { PAPER_TYPES, validatePaperFile, validatePaperLink } from "@/lib/validation/paper";
import { LocalTime } from "@/components/ui/local-time";
import { queryKeys } from "@/lib/query/keys";
import type { PaperBundle } from "@/lib/query/channels";

const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

export type PaperVersion = {
  id: string;
  versionNo: number;
  kind: "file" | "link";
  storagePath: string | null;
  externalUrl: string | null;
  notes: string;
  changeSummary: string | null;
  createdAt: string;
  submittedAt: string | null;
  uploadedBy: string;
  pending?: boolean;
};

export type ViewReceipt = { viewerId?: string; viewerName: string; viewedAt: string };

type Props = {
  groupId: string;
  paperId: string | null;
  versions: PaperVersion[];
  receipts: ViewReceipt[];
  viewerId: string;
  viewerName: string;
  viewerIsStaff: boolean;
  viewerCanPublish: boolean;
  viewerIsConsultant: boolean;
};

function patchPaper(qc: ReturnType<typeof useQueryClient>, channelId: string, updater: (prev: PaperBundle) => PaperBundle) {
  qc.setQueryData<PaperBundle>(queryKeys.paper(channelId), (prev) => (prev ? updater(prev) : prev));
}

export const PinnedPaper = memo(function PinnedPaper(props: Props) {
  const { groupId, versions, receipts, viewerId, viewerName, viewerIsStaff, viewerCanPublish, viewerIsConsultant, paperId } = props;
  const qc = useQueryClient();
  const latest = versions[0];
  const [showHistory, setShowHistory] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [opening, setOpening] = useState(false);

  async function openLatest() {
    if (!latest) return;
    setOpening(true);
    try {
      const supabase = createClient();
      if (latest.kind === "file" && latest.storagePath) {
        const { data, error } = await supabase.storage.from("papers").createSignedUrl(latest.storagePath, 300);
        if (error || !data) throw new Error("Could not open this file.");
        window.open(data.signedUrl, "_blank", "noopener,noreferrer");
      } else if (latest.externalUrl) {
        window.open(latest.externalUrl, "_blank", "noopener,noreferrer");
      }
      if (viewerIsStaff) {
        const { error } = await supabase.rpc("record_paper_view", { p_version_id: latest.id });
        if (error) throw error;
        const viewedAt = new Date().toISOString();
        patchPaper(qc, groupId, (prev) => {
          if (prev.versions[0]?.id !== latest.id) return prev;
          const others = prev.receipts.filter((r) => r.viewerId !== viewerId && !(r.viewerId === undefined && r.viewerName === viewerName));
          return { ...prev, receipts: [{ viewerId, viewerName, viewedAt }, ...others] };
        });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open this paper.");
    } finally {
      setOpening(false);
    }
  }

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!latest) throw new Error("No paper to submit.");
      const now = new Date().toISOString();
      const { error } = await createClient()
        .from("paper_versions")
        .update({ submitted_at: now })
        .eq("id", latest.id)
        .is("submitted_at", null);
      if (error) throw error;
      return now;
    },
    onMutate: async () => {
      const key = queryKeys.paper(groupId);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<PaperBundle>(key);
      const now = new Date().toISOString();
      patchPaper(qc, groupId, (prev) => ({
        ...prev,
        versions: prev.versions.map((v, i) => (i === 0 ? { ...v, submittedAt: now } : v)),
      }));
      return { previous };
    },
    onError: (error, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.paper(groupId), ctx.previous);
      toast.error(error instanceof Error ? error.message : "Could not submit this version for review.");
    },
    onSuccess: (now) => {
      patchPaper(qc, groupId, (prev) => ({
        ...prev,
        versions: prev.versions.map((v, i) => (i === 0 && v.id === latest?.id ? { ...v, submittedAt: now } : v)),
      }));
      toast.success("Submitted for review.");
    },
    onSettled: () => {},
  });

  const status = latest ? viewStatus(receipts) : null;
  const canSubmit = !!latest && viewerCanPublish && !latest.submittedAt;

  return (
    <section aria-label="Pinned paper" className="rounded-xl border border-border bg-surface lg:sticky lg:top-14 lg:z-20">
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0 border-l-2 border-accent pl-4">
          <p className="text-xs text-muted">
            Pinned paper
            {latest && (
              <>
                {" "}· <span className="font-mono">v{latest.versionNo}</span> · <LocalTime value={latest.createdAt} kind="date" />
              </>
            )}
          </p>
          {latest ? (
            <>
              <p className="mt-1 font-serif text-lg font-medium leading-snug">
                {latest.kind === "file" ? "Uploaded document" : "Linked document"}
              </p>
              {latest.changeSummary && (
                <p className="mt-1 break-words text-sm text-fg line-clamp-3">{latest.changeSummary}</p>
              )}
              {latest.notes && <p className="mt-1 text-sm text-muted line-clamp-2">{latest.notes}</p>}
              <div className="mt-2 text-xs">
                {latest.submittedAt ? (
                  <StatusLine status={status} />
                ) : (
                  <span className="text-muted">Draft · not submitted for review</span>
                )}
              </div>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">No paper uploaded yet.</p>
          )}
        </div>

        <div className="flex flex-wrap gap-2 sm:justify-end">
          {latest && (
            <button
              onClick={openLatest}
              disabled={opening}
              className="inline-flex h-11 sm:h-9 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg disabled:opacity-60"
            >
              {opening ? <Loader2 className="size-4 animate-spin" /> : <ExternalLink className="size-4" />}
              Open paper
            </button>
          )}
          {versions.length > 1 && (
            <button onClick={() => setShowHistory((v) => !v)} className="inline-flex h-11 sm:h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-surface-2 transition-colors">
              <History className="size-4" /> History
            </button>
          )}
          {canSubmit && (
            <button
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending}
              className="inline-flex h-11 sm:h-9 items-center gap-2 rounded-lg border border-accent px-3 text-sm font-medium text-accent hover:bg-surface-2 transition-colors disabled:opacity-60"
            >
              {submitMutation.isPending && <Loader2 className="size-4 animate-spin" />} Submit for review
            </button>
          )}
          {viewerCanPublish && paperId && (
            <button onClick={() => setComposerOpen((v) => !v)} className="inline-flex h-11 sm:h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-surface-2 transition-colors">
              <Upload className="size-4" /> New version
            </button>
          )}
        </div>
      </div>

      {viewerIsConsultant && (
        <p className="border-t border-border px-4 py-2 text-xs text-muted sm:px-5">View-only for consultants.</p>
      )}

      {composerOpen && viewerCanPublish && paperId && (
        <VersionComposer
          groupId={groupId}
          nextVersionNo={(latest?.versionNo ?? 0) + 1}
          viewerName={viewerName}
          onDone={() => setComposerOpen(false)}
        />
      )}

      {showHistory && (
        <ol className="grid divide-y divide-border border-t border-border text-sm">
          {versions.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-2 sm:px-5">
              <span className="min-w-0 truncate">
                <span className="font-mono text-xs">v{v.versionNo}</span> · {v.kind === "file" ? "File" : "Link"} · {v.uploadedBy}
                {v.changeSummary && <span className="text-fg"> — {v.changeSummary}</span>}
                {v.notes && <span className="text-muted"> ({v.notes})</span>}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-muted"><LocalTime value={v.createdAt} kind="date" /></span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
});

function viewStatus(receipts: ViewReceipt[]) {
  const first = receipts[0];
  return first ? { viewed: true as const, name: first.viewerName, at: first.viewedAt } : { viewed: false as const };
}

function StatusLine({ status }: { status: ReturnType<typeof viewStatus> | null }) {
  if (!status) return null;
  if (!status.viewed) {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-warning">
        <span className="size-1.5 rounded-full bg-current" /> Unreviewed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-success">
      <span className="size-1.5 rounded-full bg-current" /> Viewed by {status.name} · <LocalTime value={status.at} options={STAMP} />
    </span>
  );
}

function VersionComposer({
  groupId,
  nextVersionNo,
  viewerName,
  onDone,
}: {
  groupId: string;
  nextVersionNo: number;
  viewerName: string;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"file" | "link">("file");
  const [notes, setNotes] = useState("");
  const [changeSummary, setChangeSummary] = useState("");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const key = queryKeys.paper(groupId);
    const snapshot = qc.getQueryData<PaperBundle>(key);
    const tempId = `temp-${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    let validatedLink: string | null = null;
    if (mode === "file") {
      if (!file) return toast.error("Choose a PDF or DOCX file.");
      const problem = validatePaperFile(file);
      if (problem) return toast.error(problem);
    } else {
      const checked = validatePaperLink(link);
      if ("error" in checked) return toast.error(checked.error);
      validatedLink = checked.url;
    }

    const optimistic: PaperVersion = {
      id: tempId,
      versionNo: nextVersionNo,
      kind: mode,
      storagePath: null,
      externalUrl: validatedLink,
      notes: notes.trim(),
      changeSummary: changeSummary.trim() || null,
      createdAt: now,
      submittedAt: null,
      uploadedBy: viewerName,
      pending: true,
    };

    // Optimistically show the new version, then upload/save. Roll back the cache if saving fails.
    qc.setQueryData<PaperBundle>(key, (prev) =>
      prev ? { ...prev, versions: [optimistic, ...prev.versions], receipts: [] } : prev,
    );
    setProgress(mode === "file" ? "Uploading…" : "Publishing…");

    let storagePath: string | null = null;
    if (mode === "file" && file) {
      const ext = PAPER_TYPES[file.type];
      storagePath = `${groupId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("papers").upload(storagePath, file, { contentType: file.type, upsert: false });
      if (error) {
        qc.setQueryData(key, snapshot);
        setProgress(null);
        toast.error("Upload failed. Check your connection and try again. Nothing was saved.");
        return;
      }
    }

    startTransition(async () => {
      const res = await addPaperVersionAction({
        groupId,
        kind: mode,
        storagePath: storagePath ?? undefined,
        externalUrl: validatedLink ?? undefined,
        notes: notes.trim(),
        changeSummary: changeSummary.trim(),
      });
      setProgress(null);
      if (res.ok) {
        const created = res.version;
        qc.setQueryData<PaperBundle>(key, (prev) => {
          if (!prev) return prev;
          if (created) {
            const confirmed: PaperVersion = {
              id: created.id,
              versionNo: created.versionNo,
              kind: mode,
              storagePath,
              externalUrl: validatedLink,
              notes: notes.trim(),
              changeSummary: created.changeSummary ?? (changeSummary.trim() || null),
              createdAt: created.createdAt,
              submittedAt: null,
              uploadedBy: viewerName,
            };
            return { ...prev, versions: [confirmed, ...prev.versions.filter((v) => v.id !== tempId && v.id !== confirmed.id)], receipts: [] };
          }
          return { ...prev, versions: prev.versions.map((v) => (v.id === tempId ? { ...v, pending: false } : v)) };
        });
        toast.success(res.message ?? "Version published.");
        onDone();
      } else {
        qc.setQueryData(key, snapshot);
        if (storagePath) {
          const { error: rmErr } = await supabase.storage.from("papers").remove([storagePath]);
          toast.error(rmErr ? `${res.error} The uploaded file could not be removed.` : res.error);
        } else {
          toast.error(res.error);
        }
      }
    });
  }

  const busy = pending || progress !== null;

  return (
    <form onSubmit={submit} className="grid gap-3 border-t border-border p-4">
      <div role="radiogroup" aria-label="Version source" className="grid grid-cols-2 gap-1 rounded-lg bg-surface-2 p-1 text-sm sm:w-72">
        {(["file", "link"] as const).map((m) => (
          <button
            type="button"
            key={m}
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className={`min-h-11 sm:min-h-0 rounded-md py-2.5 sm:py-1.5 ${mode === m ? "bg-accent text-accent-fg" : ""}`}
          >
            {m === "file" ? "Upload file" : "Paste link"}
          </button>
        ))}
      </div>
      {mode === "file" ? (
        <input
          key="version-file"
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-surface-2 file:px-3 file:py-2"
        />
      ) : (
        <input
          key="version-link"
          type="url"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://docs.google.com/…"
          className="h-11 sm:h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
      )}
      <label className="grid gap-1 text-sm">
        <span className="text-xs font-medium text-muted">Change summary (optional, recommended)</span>
        <textarea
          value={changeSummary}
          onChange={(e) => setChangeSummary(e.target.value)}
          maxLength={500}
          rows={2}
          placeholder="What changed in this version? e.g. Revised Chapter 2; added survey results."
          className="rounded-lg border border-border bg-surface p-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="text-xs font-medium text-muted">Additional notes (optional)</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={1000}
          rows={2}
          placeholder="Anything else your group should know."
          className="rounded-lg border border-border bg-surface p-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
      </label>
      <div className="flex justify-end">
        <button disabled={busy} className="inline-flex h-11 sm:h-9 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-60">
          {busy && <Loader2 className="size-4 animate-spin" />} {progress ?? "Publish version"}
        </button>
      </div>
    </form>
  );
}
