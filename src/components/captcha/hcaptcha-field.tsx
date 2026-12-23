"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { LuCheck as Check, LuLoaderCircle as Loader2 } from "react-icons/lu";

type HCaptchaApi = {
  render: (
    el: HTMLElement,
    opts: {
      sitekey: string;
      size?: "normal" | "compact" | "invisible";
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    },
  ) => string;
  execute: (widgetId?: string, opts?: { async?: boolean }) => void | Promise<string>;
  reset: (widgetId?: string) => void;
};

const SITE_KEY = process.env.NEXT_PUBLIC_HCAPTCHA_SITE_KEY ?? "";
const CALLBACK = "tsyncHcaptchaReady";

/** Renders are queued until hCaptcha's own onload callback has fired. */
let apiReady = false;
const waiting = new Set<() => void>();

if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>)[CALLBACK] = () => {
    apiReady = true;
    waiting.forEach((fn) => fn());
  };
}

function api(): HCaptchaApi | undefined {
  return (window as unknown as { hcaptcha?: HCaptchaApi }).hcaptcha;
}

/**
 * Responsive hCaptcha control. hCaptcha runs in invisible mode (its challenge overlay is sized
 * by hCaptcha itself) and we draw a full-width "I'm human" checkbox so it fits every phone.
 * The solved token is written to a hidden `h-captcha-response` field and reported via `onToken`.
 * Pass a value that changes after each attempt as `resetSignal` to clear and reset it.
 */
export function HcaptchaField({ resetSignal, onToken }: { resetSignal?: unknown; onToken?: (token: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    onTokenRef.current = onToken;
  });

  useEffect(() => {
    if (!SITE_KEY) return;
    const attempt = () => {
      const hc = api();
      if (!ref.current || !hc || widgetId.current) return;
      widgetId.current = hc.render(ref.current, {
        sitekey: SITE_KEY,
        size: "invisible",
        callback: (value) => {
          setToken(value);
          setBusy(false);
          setFailed(false);
          onTokenRef.current?.(value);
        },
        "expired-callback": () => {
          setToken("");
          setBusy(false);
          onTokenRef.current?.("");
        },
        "error-callback": () => {
          setToken("");
          setBusy(false);
          setFailed(true);
          onTokenRef.current?.("");
        },
      });
    };
    if (apiReady) attempt();
    else waiting.add(attempt);
    return () => {
      waiting.delete(attempt);
    };
  }, []);

  const firstReset = useRef(true);
  useEffect(() => {
    // The reset signal changes on mount too; only reset after an actual attempt.
    if (firstReset.current) {
      firstReset.current = false;
      return;
    }
    setToken("");
    setBusy(false);
    setFailed(false);
    onTokenRef.current?.("");
    if (widgetId.current) api()?.reset(widgetId.current);
  }, [resetSignal]);

  function verify() {
    if (busy || token) return;
    const hc = api();
    if (!hc || !widgetId.current) {
      setFailed(true);
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      // Call synchronously inside the tap handler so mobile browsers treat it as a user gesture.
      void Promise.resolve(hc.execute(widgetId.current)).catch(() => {
        setBusy(false);
        setFailed(true);
      });
    } catch {
      setBusy(false);
      setFailed(true);
    }
  }

  if (!SITE_KEY) {
    return <p className="text-sm text-danger">CAPTCHA is not configured. Set NEXT_PUBLIC_HCAPTCHA_SITE_KEY.</p>;
  }

  const verified = !!token;

  return (
    <div className="grid gap-1.5">
      <button
        type="button"
        role="checkbox"
        aria-checked={verified}
        aria-label={verified ? "Verified as human" : "Verify you are human"}
        onClick={verify}
        disabled={busy || verified}
        className={`flex h-12 w-full items-center gap-3 rounded-lg border px-3 text-left text-sm transition-colors disabled:opacity-100 ${
          verified ? "border-success/50 bg-success/5" : "border-border bg-surface hover:bg-surface-2"
        }`}
      >
        <span
          className={`grid size-5 shrink-0 place-items-center rounded border ${
            verified ? "border-success bg-success text-white" : "border-border bg-bg"
          }`}
        >
          {verified ? <Check className="size-3.5" /> : busy ? <Loader2 className="size-3 animate-spin text-muted" /> : null}
        </span>
        <span className={`flex-1 ${verified ? "text-success" : ""}`}>
          {verified ? "Verified" : busy ? "Checking…" : "I'm human"}
        </span>
        <span className="text-[11px] text-muted">hCaptcha</span>
      </button>
      {failed && (
        <p role="alert" className="text-xs text-danger">
          Could not open the verification. Tap to try again.
        </p>
      )}
      {/* Server actions read this field; placed before the widget so it wins any duplicate name. */}
      <input type="hidden" name="h-captcha-response" value={token} />
      <Script src={`https://js.hcaptcha.com/1/api.js?render=explicit&onload=${CALLBACK}`} strategy="afterInteractive" />
      <div ref={ref} className="hcaptcha-host h-0 w-0 overflow-visible" aria-hidden="true" />
    </div>
  );
}
