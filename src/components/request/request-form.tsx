"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { LuCircleCheck as CheckCircle2, LuLoaderCircle as Loader2, LuBan as Ban } from "react-icons/lu";
import { submitAdviserRequestAction } from "@/app/request/actions";
import { HcaptchaField } from "@/components/captcha/hcaptcha-field";

export type FacultyOption = { id: string; name: string; accepting: boolean };

export function RequestForm({ faculty }: { faculty: FacultyOption[] }) {
  const [selected, setSelected] = useState<string>("");
  const [token, setToken] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const input = {
      facultyId: selected,
      requesterName: fd.get("requesterName"),
      requesterEmail: fd.get("requesterEmail"),
      groupName: fd.get("groupName"),
      thesisTitle: fd.get("thesisTitle"),
      abstract: fd.get("abstract") ?? "",
      members: String(fd.get("members") ?? "")
        .split("\n")
        .map((m) => m.trim())
        .filter(Boolean),
      captchaToken: token,
    };
    startTransition(async () => {
      const res = await submitAdviserRequestAction(input);
      if (res.ok) {
        setDone(true);
        toast.success("Request sent. The adviser will review it.");
      } else {
        toast.error(res.error);
        setAttempt((n) => n + 1);
      }
    });
  }

  if (done) {
    return (
      <div role="status" className="grid place-items-center gap-3 rounded-xl border border-border bg-surface-2 p-8 text-center">
        <CheckCircle2 className="size-10 text-success" />
        <h2 className="font-serif text-xl font-medium">Request received</h2>
        <p className="max-w-sm text-sm text-muted">
          You will be contacted at the email you provided once the adviser accepts or declines.
        </p>
      </div>
    );
  }

  const available = faculty.filter((f) => f.accepting).length;

  return (
    <form onSubmit={onSubmit} className="grid gap-6">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">
          Choose an adviser <span className="font-normal text-muted">({available} accepting)</span>
        </legend>
        {faculty.length === 0 && <p className="text-sm text-muted">No faculty are listed yet.</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {faculty.map((f) => {
            const checked = selected === f.id;
            return (
              <label
                key={f.id}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                  !f.accepting
                    ? "cursor-not-allowed border-border bg-surface opacity-50"
                    : checked
                      ? "cursor-pointer border-accent bg-surface-2 ring-2 ring-accent"
                      : "cursor-pointer border-border bg-surface hover:bg-surface-2"
                }`}
              >
                <span className="min-w-0">
                  <span className={`block truncate font-medium ${!f.accepting ? "line-through" : ""}`}>{f.name}</span>
                  <span className="flex items-center gap-1 text-xs text-muted">
                    {f.accepting ? "Accepting requests" : (<><Ban className="size-3" /> Not accepting requests</>)}
                  </span>
                </span>
                <input
                  type="radio"
                  name="faculty"
                  value={f.id}
                  disabled={!f.accepting}
                  checked={checked}
                  onChange={() => setSelected(f.id)}
                  className="size-4 accent-[var(--accent)]"
                  aria-label={`Select ${f.name}`}
                />
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" name="requesterName" autoComplete="name" />
        <Field label="Your email" name="requesterEmail" type="email" autoComplete="email" />
        <Field label="Group name" name="groupName" />
        <Field label="Thesis title" name="thesisTitle" />
      </div>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Abstract or topic</span>
        <textarea name="abstract" rows={4} maxLength={3000} className="rounded-lg border border-border bg-surface p-3 outline-none focus:ring-2 focus:ring-ring" />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Group members</span>
        <span className="text-xs text-muted">One name per line, up to 6.</span>
        <textarea name="members" rows={4} className="rounded-lg border border-border bg-surface p-3 outline-none focus:ring-2 focus:ring-ring" />
      </label>

      <div className="grid gap-2">
        <HcaptchaField onToken={setToken} resetSignal={attempt} />
      </div>

      <button
        type="submit"
        disabled={pending || !selected || !token}
        className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent font-medium text-accent-fg disabled:opacity-50"
      >
        {pending && <Loader2 className="size-4 animate-spin" />} Send request
      </button>
      <p className="text-xs text-muted">
        Requests are limited to 5 per network per hour and 3 per email per day.
      </p>
    </form>
  );
}

function Field({ label, name, type = "text", autoComplete }: { label: string; name: string; type?: string; autoComplete?: string }) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <input
        name={name}
        type={type}
        autoComplete={autoComplete}
        required
        className="h-11 rounded-lg border border-border bg-surface px-3 outline-none focus:ring-2 focus:ring-ring"
      />
    </label>
  );
}
