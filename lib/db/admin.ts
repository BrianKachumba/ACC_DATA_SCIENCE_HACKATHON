// Service-role Supabase client. SERVER ONLY. It bypasses Row Level Security, so use it
// only for system writes (AI logs, audit log, triage, reference numbers) after the
// route handler has already checked the user's identity and role.
import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

let cached: ReturnType<typeof createClient> | null = null;

export function createAdminClient() {
  if (!cached) {
    cached = createClient(env.supabaseUrl(), env.supabaseServiceRoleKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}
