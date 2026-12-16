"use client";

import { memo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LuExternalLink as ExternalLink, LuFileText as FileText, LuLink2 as Link2, LuLoaderCircle as Loader2, LuPin as Pin, LuUpload as Upload, LuEye as Eye, LuEyeOff as EyeOff, LuHistory as History } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { addPaperVersionAction } from "@/app/(app)/groups/[id]/actions";
import { PAPER_TYPES, validatePaperFile, validatePaperLink } from "@/lib/validation/paper";
import { LocalTime } from "@/components/ui/local-time";

const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

export type PaperVersion = {
  id: string;
  versionNo: number;
  kind: "file" | "link";
  storagePath: string | null;
  externalUrl: string | null;
  notes: string;
  createdAt: string;
  submittedAt: string | null;
  uploadedBy: string;
};

export type ViewReceipt = { viewerName: string; viewedAt: string };

type Props = {
  groupId: string;
  paperId: string | null;
  versions: PaperVersion[];
  receipts: ViewReceipt[];
  viewerIsStaff: boolean;
  viewerCanPublish: boolean;
  viewerIsConsultant: boolean;
  viewerId: string;
};

export const PinnedPaper = memo(function PinnedPaper(props: Props) {
  const { groupId, versions, receipts, viewerIsStaff, viewerCanPublish, viewerIsConsultant, paperId } = props;
  const latest = versions[0];
  const [showHistory, setShowHistory] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();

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
        router.refresh();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open this paper.");
    } finally {
      setOpening(false);
    }
  }

  const status = latest ? viewStatus(receipts) : null;
  const canSubmit = !!latest && viewerCanPublish && !latest.submittedAt;

  async function submitForReview() {
    if (!latest) return;
    setSubmitting(true);
    const supabase = createClient();
    const { error } = await supabase
      .from("paper_versions")
      .update({ submitted_at: new Date().toISOString() })
      .eq("id", latest.id)
      .is("submitted_at", null);
    setSubmitting(false);
    if (error) return toast.error("Could not submit this version for review.");
    toast.success("Submitted for review. Your adviser will be notified in their queue.");
    router.refresh();
  }

  return (
    <section aria-label="Pinned paper" className="sticky top-14 z-20 rounded-xl border border-border bg-surface shadow-sm">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-2 text-accent">
            <Pin className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-muted">Pinned paper</p>
            {latest ? (
              <>
                <p className="truncate font-medium">
                  {latest.kind === "file" ? <FileText className="mr-1 inline size-4" /> : <Link2 className="mr-1 inline size-4" />}
                  Version {latest.versionNo} · <LocalTime value={latest.createdAt} kind="date" />
                </p>
                {latest.notes && <p className="text-xs text-muted line-clamp-2">{latest.notes}</p>}
                {latest.submittedAt ? (
                  <StatusBadge status={status} />
                ) : (
                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
                    Draft · not submitted for review
                  </span>
                )}
              </>
            ) : (
              <p className="text-sm text-muted">No paper uploaded yet.</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {latest && (
            <button
              onClick={openLatest}
              disabled={opening}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg disabled:opacity-60"
            >
              {opening ? <Loader2 className="size-4 animate-spin" /> : <ExternalLink className="size-4" />}
              Open
            </button>
          )}
          {versions.length > 1 && (
            <button onClick={() => setShowHistory((v) => !v)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm">
              <History className="size-4" /> History
            </button>
          )}
          {canSubmit && (
            <button
              onClick={submitForReview}
              disabled={submitting}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-success px-3 text-sm font-medium text-white disabled:opacity-60"
            >
              {submitting && <Loader2 className="size-4 animate-spin" />} Submit for review
            </button>
          )}
          {viewerCanPublish && paperId && (
            <button onClick={() => setComposerOpen((v) => !v)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm">
              <Upload className="size-4" /> New version
            </button>
          )}
        </div>
      </div>

      {viewerIsConsultant && (
        <p className="border-t border-border px-4 py-2 text-xs text-muted">View-only for consultants.</p>
      )}

      {composerOpen && viewerCanPublish && paperId && (
        <VersionComposer
          groupId={groupId}
          onDone={() => {
            setComposerOpen(false);
            router.refresh();
          }}
        />
      )}

      {showHistory && (
        <ol className="grid gap-1 border-t border-border p-2 text-sm">
          {versions.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-surface-2">
              <span className="min-w-0 truncate">
                v{v.versionNo} · {v.kind === "file" ? "File" : "Link"} · {v.uploadedBy}
                {v.notes && <span className="text-muted"> — {v.notes}</span>}
              </span>
              <span className="shrink-0 text-xs text-muted"><LocalTime value={v.createdAt} kind="date" /></span>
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

function StatusBadge({ status }: { status: ReturnType<typeof viewStatus> | null }) {
  if (!status) return null;
  if (!status.viewed) {
    return (
      <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">
        <EyeOff className="size-3" /> Unreviewed
      </span>
    );
  }
  return (
    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-medium text-success">
      <Eye className="size-3" /> Viewed by {status.name} · <LocalTime value={status.at} options={STAMP} />
    </span>
  );
}

function VersionComposer({ groupId, onDone }: { groupId: string; onDone: () => void }) {
  const [mode, setMode] = useState<"file" | "link">("file");
  const [notes, setNotes] = useState("");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    if (mode === "file") {
      if (!file) return toast.error("Choose a PDF or DOCX file.");
      const problem = validatePaperFile(file);
      if (problem) return toast.error(problem);
      setProgress("Uploading…");
      const ext = PAPER_TYPES[file.type];
      const path = `${groupId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("papers").upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        setProgress(null);
        return toast.error("Upload failed. Check your connection and try again. Nothing was saved.");
      }
      startTransition(async () => {
        const res = await addPaperVersionAction({ groupId, kind: "file", storagePath: path, notes });
        setProgress(null);
        if (res.ok) {
          toast.success(res.message ?? "Version published.");
          onDone();
        } else {
          // The save failed after a successful upload, so remove the orphaned file.
          const { error: rmErr } = await supabase.storage.from("papers").remove([path]);
          toast.error(rmErr ? `${res.error} The uploaded file could not be removed. An admin cleanup will delete it.` : res.error);
        }
      });
    } else {
      const checked = validatePaperLink(link);
      if ("error" in checked) return toast.error(checked.error);
      startTransition(async () => {
        const res = await addPaperVersionAction({ groupId, kind: "link", externalUrl: checked.url, notes });
        if (res.ok) {
          toast.success(res.message ?? "Version published.");
          onDone();
        } else toast.error(res.error);
      });
    }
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
            className={`rounded-md py-1.5 ${mode === m ? "bg-accent text-accent-fg" : ""}`}
          >
            {m === "file" ? "Upload file" : "Paste link"}
          </button>
        ))}
      </div>
      {mode === "file" ? (
        <input
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-surface-2 file:px-3 file:py-2"
        />
      ) : (
        <input
          type="url"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://docs.google.com/…"
          className="h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
      )}
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        maxLength={1000}
        rows={2}
        placeholder="What changed in this version? (optional)"
        className="rounded-lg border border-border bg-surface p-3 text-sm outline-none focus:ring-2 focus:ring-ring"
      />
      <div className="flex justify-end">
        <button disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-60">
          {busy && <Loader2 className="size-4 animate-spin" />} {progress ?? "Publish version"}
        </button>
      </div>
    </form>
  );
}
