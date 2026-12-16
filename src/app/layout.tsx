import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: { default: "TSync", template: "%s · TSync" },
  description: "Thesis consultation and channel workspace for advisers, consultants and advisees.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {/*
          Plain external same-origin script, allowed by script-src 'self' with no nonce.
          Do not replace with next/script beforeInteractive: it injects an inline loader with a
          CSP nonce, and the browser strips that attribute before hydration, causing a mismatch.
        */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme-init.js" />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
