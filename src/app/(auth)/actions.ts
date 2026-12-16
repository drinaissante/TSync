"use server";

import { cookies, headers } from "next/headers";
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

/**
 * Supabase Auth verifies the hCaptcha token (Attack Protection). Tokens are single-use,
 * so the app forwards it and does not verify it itself.
 */
function captchaFrom(formData: FormData): { token: string } | { error: string } {
  const token = formData.get("h-captcha-response")?.toString() ?? "";
  return token ? { token } : { error: "Complete the CAPTCHA first." };
}

async function origin() {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${h.get("host")}`;
}

type AuthErr = { code?: string; status?: number; message: string };

function logAuthError(step: string, error: AuthErr) {
  if (process.env.NODE_ENV !== "production") {
    console.error(`[auth-error] ${step}`, { code: error.code, status: error.status, message: error.message });
  }
}

function mapCaptchaError(error: AuthErr): string | null {
  if (error.code === "captcha_failed" || /captcha/i.test(error.message)) {
    return "CAPTCHA could not be verified. Please complete it again.";
  }
  return null;
}

/** fetch failed / status 0 means the request never reached Supabase. */
function isNetworkError(error: AuthErr): boolean {
  return error.status === 0 || /fetch failed|network|timed? ?out|abort|econnreset|enotfound/i.test(error.message ?? "");
}

function mapRateLimitError(error: AuthErr): string | null {
  if (error.code === "over_request_rate_limit" || error.status === 429 || /rate limit/i.test(error.message)) {
    return "Too many attempts. Wait a minute and try again.";
  }
  return null;
}

export async function signUpAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const captcha = captchaFrom(formData);
  if ("error" in captcha) return { status: "error", message: captcha.error };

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
      captchaToken: captcha.token,
    },
  });
  if (error) {
    logAuthError("signUp", error);
    if (isNetworkError(error)) {
      return { status: "error", message: "Could not reach the sign-up service. Check your internet connection and try again." };
    }
    const message = mapCaptchaError(error) ?? mapRateLimitError(error);
    if (message) return { status: "error", message };
    return { status: "error", message: error.message || "Sign up failed. Please try again." };
  }

  return { status: "check_email", email: parsed.data.email };
}

export async function signInAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const captcha = captchaFrom(formData);
  if ("error" in captcha) return { status: "error", message: captcha.error };

  const email = emailSchema.safeParse(formData.get("email"));
  const password = z.string().min(1, "Enter your password.").safeParse(formData.get("password"));
  if (!email.success) return { status: "error", message: email.error.issues[0].message };
  if (!password.success) return { status: "error", message: password.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: email.data,
    password: password.data,
    options: { captchaToken: captcha.token },
  });
  if (error) {
    logAuthError("signIn", error);
    if (isNetworkError(error)) {
      return { status: "error", message: "Could not reach the sign-in service. Check your internet connection and try again." };
    }
    if (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message)) {
      return { status: "unconfirmed", email: email.data, message: "Confirm your email before signing in." };
    }
    const message = mapCaptchaError(error) ?? mapRateLimitError(error);
    if (message) return { status: "error", message };
    if (error.code === "invalid_credentials" || /invalid login credentials/i.test(error.message)) {
      return { status: "error", message: "Email or password is incorrect." };
    }
    return { status: "error", message: "Sign in failed. Please try again." };
  }

  redirect(safeNext(formData.get("next")?.toString()));
}

export async function resendConfirmationAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = emailSchema.safeParse(formData.get("email"));
  if (!email.success) return { status: "error", message: email.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: email.data,
    options: { emailRedirectTo: `${await origin()}/auth/confirm` },
  });
  if (error) {
    logAuthError("resend", error);
    if (isNetworkError(error)) {
      return { status: "error", message: "Could not reach the email service. Check your internet connection and try again." };
    }
    return { status: "error", message: "Could not resend the confirmation email. Try again in a minute." };
  }
  return { status: "check_email", email: email.data };
}

export async function signOutAction() {
  const supabase = await createClient();
  // Do not let a slow Auth server keep the button pending. After 3s, fall through and clear
  // the local session cookies ourselves.
  const signOut = supabase.auth.signOut().catch(() => null);
  await Promise.race([signOut, new Promise((resolve) => setTimeout(resolve, 3000))]);

  try {
    const cookieStore = await cookies();
    for (const { name } of cookieStore.getAll()) {
      if (name.startsWith("sb-") && name.includes("-auth-token")) cookieStore.delete(name);
    }
  } catch {
    // Cookie jar unavailable; the redirect still signs the user out of this page.
  }
  redirect("/login");
}
