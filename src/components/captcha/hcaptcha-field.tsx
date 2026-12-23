"use client";

import { useEffect, useRef } from "react";
import Script from "next/script";

type HCaptchaApi = {
  render: (
    el: HTMLElement,
    opts: {
      sitekey: string;
      size?: "normal" | "compact" | "invisible";
      theme?: "light" | "dark";
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    },
  ) => string;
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
 * Native hCaptcha checkbox (`size: "normal"`, 303×78). The surrounding layout reserves at
 * least 303px of width on phones (negative margins borrow card padding) so the real widget,
 * with hCaptcha's own challenge overlay, renders unscaled on mobile, tablet and desktop.
 * Pass `resetSignal` (changing value) to clear and reset after a failed attempt.
 */
export function HcaptchaField({ resetSignal, onToken }: { resetSignal?: unknown; onToken?: (token: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);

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
        size: "normal",
        callback: (token) => onTokenRef.current?.(token),
        "expired-callback": () => onTokenRef.current?.(""),
        "error-callback": () => onTokenRef.current?.(""),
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
    onTokenRef.current?.("");
    if (widgetId.current) api()?.reset(widgetId.current);
  }, [resetSignal]);

  if (!SITE_KEY) {
    return <p className="text-sm text-danger">CAPTCHA is not configured. Set NEXT_PUBLIC_HCAPTCHA_SITE_KEY.</p>;
  }

  return (
    <>
      <Script src={`https://js.hcaptcha.com/1/api.js?render=explicit&onload=${CALLBACK}`} strategy="afterInteractive" />
      {/* Mobile zoom (CSS) shrinks the real 303px widget to ~261px; overflow-x-auto is only a sub-320px safety net. */}
      <div className="flex w-full justify-center overflow-x-auto">
        <div ref={ref} className="hcaptcha-host mx-auto min-h-[78px] w-[303px]" />
      </div>
    </>
  );
}
