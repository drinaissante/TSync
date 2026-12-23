"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { LuLoaderCircle as Loader2, LuMail as Mail, LuMailCheck as MailCheck } from "react-icons/lu";
import { signInAction, signUpAction, resendConfirmationAction, type AuthState } from "@/app/(auth)/actions";
import { HcaptchaField } from "@/components/captcha/hcaptcha-field";

const INITIAL: AuthState = { status: "idle" };

const ACCOUNT_ROLES = [
  {
    value: "faculty",
    label: "Faculty",
    help: "Request Adviser, Co-adviser, or Consultant roles from your dashboard after signing in.",
  },
  {
    value: "advisee",
    label: "Student",
    help: "Join your thesis group with an invite link from your adviser.",
  },
] as const;

export function AuthForms({ mode, next, inviteRole }: { mode: "login" | "signup"; next: string; inviteRole?: string }) {
  return mode === "login" ? <LoginForm next={next} /> : <SignupForm next={next} inviteRole={inviteRole} />;
}

function Field({ label, name, type = "text", autoComplete }: {
  label: string; name: string; type?: string; autoComplete?: string;
}) {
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

function ErrorLine({ state }: { state: AuthState }) {
  if (state.status !== "error" && state.status !== "unconfirmed") return null;
  return (
    <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
      {state.message}
    </p>
  );
}

function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signInAction, INITIAL);
  const [token, setToken] = useState("");
  return (
    <div className="grid gap-4">
      <form action={action} className="grid gap-4">
        <input type="hidden" name="next" value={next} />
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field label="Password" name="password" type="password" autoComplete="current-password" />
        <HcaptchaField resetSignal={state} onToken={setToken} />
        <ErrorLine state={state} />
        <button
          disabled={pending || !token}
          className="h-11 rounded-lg bg-accent text-accent-fg font-medium disabled:opacity-60 inline-flex items-center justify-center gap-2"
        >
          {pending && <Loader2 className="size-4 animate-spin" />} Sign in
        </button>
      </form>

      {state.status === "unconfirmed" && (
        <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <p className="font-medium">Confirm your email first</p>
          <p className="text-muted mt-1">
            We sent a confirmation link to {state.email}. You can sign in after clicking it.
          </p>
          <ResendForm email={state.email ?? ""} />
        </div>
      )}
    </div>
  );
}

function ResendForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(resendConfirmationAction, INITIAL);
  useEffect(() => {
    if (state.status === "check_email") toast.success("Confirmation email sent again.");
  }, [state.status]);
  return (
    <form action={action} className="mt-2 grid gap-2">
      <input type="hidden" name="email" value={email} />
      {state.status === "error" && <p className="text-xs text-danger">{state.message}</p>}
      <button disabled={pending} className="inline-flex min-h-11 w-fit items-center text-accent underline underline-offset-2 text-sm disabled:opacity-60 sm:min-h-0">
        {pending ? "Sending…" : "Resend confirmation email"}
      </button>
    </form>
  );
}

function SignupForm({ next, inviteRole }: { next: string; inviteRole?: string }) {
  const [state, action, pending] = useActionState(signUpAction, INITIAL);
  const [token, setToken] = useState("");
  const locked = !!inviteRole;
  const initialAccountRole = inviteRole && inviteRole !== "advisee" ? "faculty" : "advisee";
  const [accountRole, setAccountRole] = useState<"faculty" | "advisee">(initialAccountRole);

  if (state.status === "check_email") {
    return (
      <div role="status" className="grid place-items-center text-center gap-3 rounded-xl border border-border bg-surface-2 p-6">
        <MailCheck className="size-10 text-accent" />
        <h2 className="font-serif text-xl font-medium">Confirm your email to continue</h2>
        <p className="text-sm text-muted">
          We sent a confirmation link to <strong className="text-fg">{state.email}</strong>.
          You must click it before you can sign in.
        </p>
        <ResendForm email={state.email ?? ""} />
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Full name" name="fullName" autoComplete="name" />
      <Field label="Email" name="email" type="email" autoComplete="email" />
      <Field label="Password (8+ characters)" name="password" type="password" autoComplete="new-password" />
      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">I am signing up as</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {ACCOUNT_ROLES.map((option) => {
            const selected = accountRole === option.value;
            return (
              <label
                key={option.value}
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-ring ${
                  selected ? "border-accent bg-surface-2" : "border-border bg-surface hover:bg-surface-2"
                } ${locked ? "cursor-default" : ""}`}
              >
                <input
                  type="radio"
                  name={locked ? undefined : "role"}
                  value={option.value}
                  checked={selected}
                  onChange={() => setAccountRole(option.value)}
                  disabled={locked}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border bg-bg ${
                    selected ? "border-accent" : "border-border"
                  }`}
                >
                  {selected && <span className="size-2.5 rounded-full bg-accent" />}
                </span>
                <span className="min-w-0">
                  <span className="block font-medium">{option.label}</span>
                  <span className="mt-0.5 block text-xs text-muted">{option.help}</span>
                </span>
              </label>
            );
          })}
        </div>
        {locked && <input type="hidden" name="role" value={accountRole} />}
        <p className="text-xs text-muted">
          {initialAccountRole === "faculty" && locked
            ? "This invite is for a faculty role. After confirming your email, sign in and submit the matching role request; a superadmin must approve it before the invite can be redeemed."
            : "You can request faculty roles after your email is confirmed. Students join groups with invite links."}
        </p>
      </fieldset>
      <p className="flex gap-2 text-xs text-muted">
        <Mail className="size-4 shrink-0" />
        You will receive an email to confirm your address. Sign-in stays locked until you confirm.
      </p>
      <HcaptchaField resetSignal={state} onToken={setToken} />
      <ErrorLine state={state} />
      <button
        disabled={pending || !token}
        className="h-11 rounded-lg bg-accent text-accent-fg font-medium disabled:opacity-60 inline-flex items-center justify-center gap-2"
      >
        {pending && <Loader2 className="size-4 animate-spin" />} Create account
      </button>
    </form>
  );
}
