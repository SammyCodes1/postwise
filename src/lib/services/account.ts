import "server-only";
import type { AdminSupabase } from "../supabase/admin";
import { disconnect } from "./linkedin";

// Data export & delete (plan §3.1 #12, §7 consent/privacy, API Terms §4).

export const EXPORT_TABLES = [
  "profiles",
  "voice_profiles",
  "linkedin_profiles",
  "sources",
  "source_facts",
  "pillars",
  "drafts",
  "draft_edits",
  "claims",
  "publications",
  "stats_snapshots",
  "comment_assists",
  "engage_targets",
  "outreach_drafts",
  "weekly_reports",
  "rotation_log",
  "safety_events",
  "subscriptions",
  "audit_log",
  "llm_usage",
] as const;

/** Everything we hold about the user, minus token ciphertext and vectors. */
export async function exportUserData(admin: AdminSupabase, userId: string) {
  const out: Record<string, unknown> = { exported_at: new Date().toISOString(), user_id: userId };
  for (const t of EXPORT_TABLES) {
    const col = t === "profiles" ? "id" : "user_id";
    const { data } = await admin.from(t).select("*").eq(col, userId);
    out[t] = (data ?? []).map((row: Record<string, unknown>) => {
      const { embedding: _e, topic_embedding: _t, ...rest } = row;
      void _e;
      void _t;
      return rest;
    });
  }
  const { data: conn } = await admin.from("linkedin_connections").select("app, person_urn, scopes, token_expires_at, status, connected_at").eq("user_id", userId);
  out.linkedin_connections = conn ?? [];
  return out;
}

/** Revoke LinkedIn tokens, delete stored files, then delete the auth user (cascades every table). */
export async function deleteUserAccount(admin: AdminSupabase, userId: string) {
  await disconnect(admin, userId);
  for (const bucket of ["sources", "media"]) {
    const { data: files } = await admin.storage.from(bucket).list(userId, { limit: 1000 });
    if (files?.length) await admin.storage.from(bucket).remove(files.map((f) => `${userId}/${f.name}`));
  }
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw new Error(error.message);
}
