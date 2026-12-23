"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Script from "next/script";

const WIDGET_WIDTH = 303;
const WIDGET_HEIGHT = 78;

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
 * hCaptcha widget. Inside a <form>, the token lands in `h-captcha-response` for the server action.
 * Pass `onToken` when the token is kept in component state instead. Pass a value that changes
 * after each attempt as `resetSignal` to reset the widget.
 */
export function HcaptchaField({ resetSignal, onToken }: { resetSignal?: unknown; onToken?: (token: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  // Start at 1 so SSR/first client render match; ResizeObserver fits it right after mount.
  const [scale, setScale] = useState(1);

  useEffect(() => {
    onTokenRef.current = onToken;
  });

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const update = () => {
      const width = wrap.clientWidth;
      if (width > 0) setScale(Math.min(1, width / WIDGET_WIDTH));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(wrap);
    window.addEventListener("orientationchange", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  useEffect(() => {
    if (!SITE_KEY) return;
    const attempt = () => {
      const hc = api();
      if (!ref.current || !hc || widgetId.current) return;
      // Always use the standard checkbox; the compact size rendered as an unreliable small cube on phones.
      // The host is scaled to fit narrow cards below via --hcaptcha-scale.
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
    if (widgetId.current) {
      onTokenRef.current?.("");
      api()?.reset(widgetId.current);
    }
  }, [resetSignal]);

  if (!SITE_KEY) {
    return <p className="text-sm text-danger">CAPTCHA is not configured. Set NEXT_PUBLIC_HCAPTCHA_SITE_KEY.</p>;
  }

  return (
    <>
      <Script src={`https://js.hcaptcha.com/1/api.js?render=explicit&onload=${CALLBACK}`} strategy="afterInteractive" />
      <div ref={wrapRef} className="hcaptcha-fit w-full">
        <div
          ref={ref}
          className="hcaptcha-host"
          style={
            {
              "--hcaptcha-scale": String(scale),
              width: Math.round(WIDGET_WIDTH * scale),
              height: Math.round(WIDGET_HEIGHT * scale),
            } as CSSProperties
          }
        />
      </div>
    </>
  );
}
