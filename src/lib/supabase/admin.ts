import "server-only";
import { createClient } from "@supabase/supabase-js";
import { configured, env, NotConfiguredError } from "../env";

/**
 * Service-role client: bypasses RLS. Server-only. Use ONLY after verifying the
 * acting user (or for cron/webhooks that authenticate with their own secret).
 */
export function createAdminClient() {
  if (!configured.serviceRole()) throw new NotConfiguredError("Supabase service role");
  return createClient(env.supabaseUrl(), env.serviceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type AdminSupabase = ReturnType<typeof createAdminClient>;
