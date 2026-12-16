import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import type { Role } from "@/lib/types";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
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
  role: Role;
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
  return {
    id: userId,
    email: profile.email,
    role: profile.role as Role,
    fullName: profile.full_name,
    // A session is only issued after email confirmation, so a valid claim means a confirmed account.
    confirmed: true,
    isSuperadmin: profile.is_superadmin === true,
  };
});
