import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client. Server-only: used by the scheduled cleanup route.
 * Never import this from a component or any file that reaches the browser.
 */
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
