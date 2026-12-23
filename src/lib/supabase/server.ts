import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import type { AccountRole, FacultyCapability } from "@/lib/types";

/** Fails a stalled Supabase request instead of letting a slow network hang for a long time. */
async function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("Supabase request timed out")), 20_000);
  const outer = init?.signal;
  const onOuterAbort = () => controller.abort(outer?.reason);
  if (outer) {
    if (outer.aborted) controller.abort(outer.reason);
    else outer.addEventListener("abort", onOuterAbort, { once: true });
  }
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", onOuterAbort);
  }
}

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { fetch: fetchWithTimeout },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(toSet) {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component; the proxy refreshes the session instead.
        }
      },
    },
  });
}

export type CurrentUser = {
  id: string;
  email: string;
  role: AccountRole;
  capabilities: FacultyCapability[];
  fullName: string;
  confirmed: boolean;
  isSuperadmin: boolean;
};

/**
 * Deduplicated per request, so layouts and pages share one lookup.
 * Uses getClaims() rather than getUser(): with asymmetric signing keys the JWT is verified
 * locally instead of calling the Auth server on every render.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims.sub;
  if (!userId) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name, email, is_superadmin")
    .eq("id", userId)
    .maybeSingle();
  if (!profile) return null;
  const { data: capabilityRows } = await supabase
    .from("faculty_capabilities")
    .select("capability")
    .eq("profile_id", userId);
  const capabilities = profile.role === "faculty"
    ? ((capabilityRows ?? []) as { capability: string }[])
        .map((row) => row.capability)
        .filter((value): value is FacultyCapability =>
          value === "adviser" || value === "co_adviser" || value === "consultant",
        )
    : [];
  return {
    id: userId,
    email: profile.email,
    role: profile.role as AccountRole,
    capabilities,
    fullName: profile.full_name,
    // A session is only issued after email confirmation, so a valid claim means a confirmed account.
    confirmed: true,
    isSuperadmin: profile.is_superadmin === true,
  };
});
