"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";

export type AuthState = {
  status: "idle" | "error" | "check_email" | "unconfirmed";
  message?: string;
  email?: string;
};

const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address.");
const passwordSchema = z.string().min(8, "Use at least 8 characters.").max(72);

async function origin() {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${h.get("host")}`;
}

export async function signUpAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = z
    .object({
      fullName: z.string().trim().min(1, "Enter your name.").max(120),
      email: emailSchema,
      password: passwordSchema,
      role: z.enum(["adviser", "co_adviser", "consultant", "advisee"]),
      next: z.string().optional(),
    })
    .safeParse({
      fullName: formData.get("fullName"),
      email: formData.get("email"),
      password: formData.get("password"),
      role: formData.get("role"),
      next: formData.get("next") ?? undefined,
    });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0].message };

  const next = safeNext(parsed.data.next);
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName, role: parsed.data.role },
      emailRedirectTo: `${await origin()}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { status: "error", message: error.message };

  return { status: "check_email", email: parsed.data.email };
}

export async function signInAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = emailSchema.safeParse(formData.get("email"));
  const password = z.string().min(1, "Enter your password.").safeParse(formData.get("password"));
  if (!email.success) return { status: "error", message: email.error.issues[0].message };
  if (!password.success) return { status: "error", message: password.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: email.data, password: password.data });
  if (error) {
    if (/not confirmed/i.test(error.message)) {
      return { status: "unconfirmed", email: email.data, message: "Confirm your email before signing in." };
    }
    return { status: "error", message: "Email or password is incorrect." };
  }

  redirect(safeNext(formData.get("next")?.toString()));
}

export async function resendConfirmationAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = emailSchema.safeParse(formData.get("email"));
  if (!email.success) return { status: "error", message: email.error.issues[0].message };
  const supabase = await createClient();
  await supabase.auth.resend({
    type: "signup",
    email: email.data,
    options: { emailRedirectTo: `${await origin()}/auth/confirm` },
  });
  return { status: "check_email", email: email.data };
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
