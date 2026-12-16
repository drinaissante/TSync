"use server";

import { headers } from "next/headers";
import { createHash } from "node:crypto";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type SubmitResult = { ok: true } | { ok: false; error: string };

const schema = z.object({
  facultyId: z.string().uuid("Choose a faculty member."),
  requesterName: z.string().trim().min(1, "Enter your name.").max(120),
  requesterEmail: z.string().trim().toLowerCase().email("Enter a valid email address."),
  groupName: z.string().trim().min(2, "Enter a group name.").max(120),
  thesisTitle: z.string().trim().min(3, "Enter the thesis title.").max(300),
  abstract: z.string().trim().max(3000).default(""),
  members: z.array(z.string().trim().min(1).max(120)).max(6).default([]),
  captchaToken: z.string().min(1, "Complete the CAPTCHA first."),
});

async function clientIp() {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip") || "unknown";
}

async function verifyCaptcha(token: string, ip: string) {
  const secret = process.env.HCAPTCHA_SECRET_KEY;
  if (!secret) throw new Error("CAPTCHA is not configured on the server.");
  const body = new URLSearchParams({ secret, response: token, remoteip: ip });
  const res = await fetch("https://api.hcaptcha.com/siteverify", { method: "POST", body });
  const data = (await res.json()) as { success: boolean };
  return data.success === true;
}

export async function submitAdviserRequestAction(input: unknown): Promise<SubmitResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const v = parsed.data;

  const ip = await clientIp();
  let human = false;
  try {
    human = await verifyCaptcha(v.captchaToken, ip);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "CAPTCHA check failed." };
  }
  if (!human) return { ok: false, error: "CAPTCHA check failed. Please try again." };

  const ipHash = createHash("sha256").update(`${ip}|tsync-rate`).digest("hex");
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_adviser_request", {
    p_target: v.facultyId,
    p_requester_name: v.requesterName,
    p_requester_email: v.requesterEmail,
    p_group_name: v.groupName,
    p_thesis_title: v.thesisTitle,
    p_abstract: v.abstract,
    p_member_names: v.members.filter(Boolean),
    p_ip_hash: ipHash,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
