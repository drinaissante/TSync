"use client";

import { useState } from "react";
import { toast } from "sonner";
import { LuCheck as Check, LuCopy as Copy, LuLink2 as Link2, LuLoaderCircle as Loader2 } from "react-icons/lu";
import { createClient } from "@/lib/supabase/client";

type TargetOption = { value: string; label: string; role: "adviser" | "co_adviser" | "consultant" | "advisee"; subRole?: "leader" | "member" };

const ALL_TARGETS: TargetOption[] = [
  { value: "advisee_member", label: "Student (member)", role: "advisee", subRole: "member" },
  { value: "advisee_leader", label: "Student (leader)", role: "advisee", subRole: "leader" },
  { value: "co_adviser", label: "Co-adviser", role: "co_adviser" },
  { value: "consultant", label: "Consultant", role: "consultant" },
];

const LEADER_TARGETS = ALL_TARGETS.filter((t) => t.value === "advisee_member");

const EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Hex(input: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function InviteLinksPanel({ groupId, leaderOnly = false }: { groupId: string; leaderOnly?: boolean }) {
  const targets = leaderOnly ? LEADER_TARGETS : ALL_TARGETS;
  const [target, setTarget] = useState(targets[0].value);
  const [maxUses, setMaxUses] = useState(5);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function create() {
    const option = targets.find((t) => t.value === target);
    if (!option) return;
    const limit = Math.min(500, Math.max(1, Math.floor(maxUses) || 1));
    setBusy(true);
    try {
      const supabase = createClient();
      const { data: claimsData } = await supabase.auth.getClaims();
      const userId = claimsData?.claims.sub;
      if (!userId) throw new Error("Sign in again to create a link.");

      const token = randomToken();
      const { error } = await supabase.from("invite_links").insert({
        token_hash: await sha256Hex(token),
        group_id: groupId,
        target_role: option.role,
        target_sub_role: option.subRole ?? null,
        created_by: userId,
        max_uses: limit,
        expires_at: new Date(Date.now() + EXPIRY_MS).toISOString(),
      });
      if (error) throw error;

      setLink(`${window.location.origin}/invite/${token}`);
      setCopied(false);
      toast.success("Invite link created. It expires in 7 days.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create the link.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    toast.success("Link copied.");
  }

  return (
    <div className="grid gap-2 border-t border-border pt-3">
      <p className="flex items-center gap-2 text-sm font-semibold"><Link2 className="size-4" /> Invite link</p>
      <label className="grid gap-1 text-xs text-muted">
        Invite as
        <select
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className="h-9 rounded-lg border border-border bg-surface px-2 text-sm text-fg"
        >
          {targets.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-xs text-muted">
        Max uses (1–500)
        <input
          type="number"
          min={1}
          max={500}
          value={maxUses}
          onChange={(e) => setMaxUses(Number(e.target.value))}
          className="h-9 rounded-lg border border-border bg-surface px-2 text-sm text-fg"
        />
      </label>
      <button
        onClick={create}
        disabled={busy}
        className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-accent text-sm font-medium text-accent-fg disabled:opacity-60"
      >
        {busy && <Loader2 className="size-4 animate-spin" />} Generate link
      </button>
      {link && (
        <div className="grid gap-2 rounded-lg bg-surface-2 p-2">
          <p className="break-all text-xs">{link}</p>
          <p className="text-[11px] text-muted">Shown once. Valid for 7 days or until max uses is reached.</p>
          <button onClick={copy} className="inline-flex h-8 items-center justify-center gap-2 rounded-lg border border-border text-xs">
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      )}
    </div>
  );
}
