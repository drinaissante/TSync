import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Routes that require a signed-in account. Everything else is public. */
const PROTECTED = ["/dashboard", "/groups", "/schedule", "/bookings", "/requests", "/profile", "/invites", "/join", "/admin", "/admin/requests"];

function supabaseOrigins(): string[] {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    return [url.origin, `wss://${url.host}`];
  } catch {
    return [];
  }
}

/**
 * Strict CSP with a per-request nonce for scripts. Next.js reads the nonce from this header and
 * adds it to the scripts it emits. 'strict-dynamic' lets those trusted scripts load hCaptcha's
 * loader. Styles intentionally allow 'unsafe-inline' without a nonce (see style-src below).
 */
function buildCsp(nonce: string, isDev: boolean): string {
  const connect = [
    "'self'",
    ...supabaseOrigins(),
    "https://api.hcaptcha.com",
    "https://hcaptcha.com",
    "https://*.hcaptcha.com",
  ];
  if (isDev) connect.push("ws:");

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""} https://js.hcaptcha.com https://hcaptcha.com https://*.hcaptcha.com`,
    // No nonce here: a nonce would make browsers ignore 'unsafe-inline', blocking the inline
    // style attributes used by the Next.js dev overlay and the hCaptcha widget.
    "style-src 'self' 'unsafe-inline' https://newassets.hcaptcha.com",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src ${connect.join(" ")}`,
    "frame-src https://newassets.hcaptcha.com https://hcaptcha.com https://*.hcaptcha.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (!isDev) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce, process.env.NODE_ENV === "development");

  // Clone headers at call time so cookie updates made while refreshing the session are included.
  const nextResponse = () => {
    const headers = new Headers(request.headers);
    headers.set("x-nonce", nonce);
    headers.set("Content-Security-Policy", csp);
    const res = NextResponse.next({ request: { headers } });
    res.headers.set("Content-Security-Policy", csp);
    return res;
  };

  let response = nextResponse();

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = nextResponse();
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Refreshes the session cookie when needed and verifies the JWT. getClaims uses local
  // verification with asymmetric signing keys, so most requests make no Auth call.
  // Do not add logic between createServerClient and getClaims.
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims ?? null;

  const path = request.nextUrl.pathname;
  const isProtected = PROTECTED.some((p) => path === p || path.startsWith(p + "/"));

  if (isProtected && !claims) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", path + request.nextUrl.search);
    const redirect = NextResponse.redirect(url);
    redirect.headers.set("Content-Security-Policy", csp);
    // Keep any cookie updates made while refreshing (including cleared cookies).
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|css|js)$).*)"],
};
