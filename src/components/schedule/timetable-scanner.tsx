"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LuLoaderCircle as Loader2, LuPlus as Plus, LuScanLine as ScanLine, LuSparkles as Sparkles, LuTrash2 as Trash2, LuUpload as Upload } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";
import { TIMETABLE_MAX_BYTES, TIMETABLE_MIME, type ScannedBlock } from "@/lib/ai/timetable";
import { applyTimetableAction, scanTimetableAction } from "@/app/(app)/schedule/scan-actions";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const inputCls = "h-9 rounded-lg border border-border bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-ring";

type Stage = "idle" | "uploading" | "ready" | "scanning" | "review";

export function TimetableScanner({ userId }: { userId: string }) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<ScannedBlock[]>([]);
  const [notes, setNotes] = useState("");
  const [model, setModel] = useState("");
  const [applying, startTransition] = useTransition();

  function pick(f: File | null) {
    setPath(null);
    setBlocks([]);
    setStage("idle");
    if (!f) return setFile(null);
    if (!TIMETABLE_MIME[f.type]) return toast.error("Upload a JPG, PNG, WebP image or a PDF.");
    if (f.size > TIMETABLE_MAX_BYTES) return toast.error("Files must be 10 MB or smaller.");
    setFile(f);
    setStage("ready");
  }

  async function upload(): Promise<string | null> {
    if (!file) return null;
    setStage("uploading");
    const supabase = createClient();
    const newPath = `${userId}/${crypto.randomUUID()}.${TIMETABLE_MIME[file.type]}`;
    const { error } = await supabase.storage.from("timetables").upload(newPath, file, { contentType: file.type, upsert: false });
    if (error) {
      setStage("ready");
      toast.error("Upload failed. Check your connection and try again.");
      return null;
    }
    setPath(newPath);
    setStage("ready");
    return newPath;
  }

  /** Upload if needed, then run one scan. Nothing runs automatically after the upload. */
  async function scan() {
    const target = path ?? (await upload());
    if (!target || !file) return;
    setStage("scanning");
    const res = await scanTimetableAction(target, file.type);
    if (!res.ok) {
      setStage("ready");
      return toast.error(res.error);
    }
    setBlocks(res.blocks);
    setNotes(res.notes);
    setModel(res.model);
    setStage("review");
    if (res.blocks.length === 0) toast.message("No classes were found. Add blocks manually or try another file.");
  }

  function update(i: number, patch: Partial<ScannedBlock>) {
    setBlocks((prev) => prev.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));
  }

  function apply() {
    const invalid = blocks.find((b) => b.end_time <= b.start_time);
    if (invalid) return toast.error("Each block needs an end time after its start time.");
    startTransition(async () => {
      const res = await applyTimetableAction(blocks);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Saved ${res.count} busy block${res.count === 1 ? "" : "s"}.`);
      setStage("idle");
      setFile(null);
      setPath(null);
      setBlocks([]);
      router.refresh();
    });
  }

  const busy = stage === "uploading" || stage === "scanning";

  return (
    <section className="grid gap-4 rounded-xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <ScanLine className="size-4" /> Timetable scanner
      </h2>
      <p className="text-xs text-muted">
        Upload a photo or PDF of your timetable. Nothing is sent to the AI until you click Scan. Review the results before they are saved as busy time.
      </p>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-surface-2">
          <Upload className="size-4" />
          <span>{file ? file.name : "Choose image or PDF"}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="sr-only"
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
            disabled={busy}
          />
        </label>
        <button
          onClick={scan}
          disabled={!file || busy}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {stage === "uploading" ? "Uploading…" : stage === "scanning" ? "Scanning…" : "Scan with AI"}
        </button>
      </div>

      {stage === "review" && (
        <div className="grid gap-3">
          <p className="text-xs text-muted">
            Found {blocks.length} block{blocks.length === 1 ? "" : "s"} · model {model}
            {notes && <span> · {notes}</span>}
          </p>

          <ul className="grid gap-2">
            {blocks.map((b, i) => (
              <li key={`${i}-${b.day_of_week}-${b.start_time}`} className="grid grid-cols-2 gap-2 rounded-lg border border-border p-2 sm:grid-cols-[auto_auto_auto_1fr_auto] sm:items-center">
                <select value={b.day_of_week} onChange={(e) => update(i, { day_of_week: Number(e.target.value) })} className={inputCls} aria-label="Day">
                  {DAYS.map((d, idx) => (
                    <option key={d} value={idx}>{d}</option>
                  ))}
                </select>
                <input type="time" value={b.start_time} onChange={(e) => update(i, { start_time: e.target.value })} className={inputCls} aria-label="Start" />
                <input type="time" value={b.end_time} onChange={(e) => update(i, { end_time: e.target.value })} className={inputCls} aria-label="End" />
                <input value={b.label} maxLength={120} onChange={(e) => update(i, { label: e.target.value })} className={`${inputCls} col-span-2 sm:col-span-1`} placeholder="Label" aria-label="Label" />
                <button
                  onClick={() => setBlocks((prev) => prev.filter((_, idx) => idx !== i))}
                  aria-label="Remove block"
                  className="grid size-9 place-items-center justify-self-end rounded-lg hover:bg-surface-2"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>

          <button
            onClick={() => setBlocks((prev) => [...prev, { day_of_week: 1, start_time: "09:00", end_time: "10:00", label: "" }])}
            className="inline-flex w-fit items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-xs"
          >
            <Plus className="size-3.5" /> Add block
          </button>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              onClick={() => { setStage("ready"); setBlocks([]); }}
              className="h-9 rounded-lg border border-border px-3 text-sm"
            >
              Discard
            </button>
            <button
              onClick={apply}
              disabled={applying}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-60"
            >
              {applying && <Loader2 className="size-4 animate-spin" />} Save as busy time
            </button>
          </div>
          <p className="text-[11px] text-muted">Saving replaces the blocks from your previous scan. Blocks you added by hand are kept.</p>
        </div>
      )}
    </section>
  );
}
