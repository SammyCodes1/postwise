import "server-only";
import { configured, env, NotConfiguredError } from "../env";
import { decryptSecret, encryptSecret } from "../crypto";
import { revokeToken } from "../linkedin/api";
import type { AdminSupabase } from "../supabase/admin";

export async function saveConnection(
  admin: AdminSupabase,
  opts: { userId: string; personUrn: string; accessToken: string; expiresIn: number; scopes: string[]; app?: "share" | "cm" },
) {
  if (!configured.linkedin()) throw new NotConfiguredError("LinkedIn");
  const { error } = await admin.from("linkedin_connections").upsert(
    {
      user_id: opts.userId,
      app: opts.app ?? "share",
      person_urn: opts.personUrn,
      scopes: opts.scopes,
      access_token_enc: encryptSecret(opts.accessToken, env.tokenKey()),
      token_expires_at: new Date(Date.now() + opts.expiresIn * 1000).toISOString(),
      status: "active",
      last_error: null,
      consecutive_failures: 0,
      reminder_50_sent_at: null,
      reminder_57_sent_at: null,
      connected_at: new Date().toISOString(),
    },
    { onConflict: "user_id,app" },
  );
  if (error) throw new Error(error.message);
  await admin.from("audit_log").insert({ user_id: opts.userId, actor: "user", action: "linkedin.connected", target: opts.personUrn, detail: { scopes: opts.scopes } });
}

export async function getAccessToken(admin: AdminSupabase, userId: string, app: "share" | "cm" = "share") {
  const { data } = await admin
    .from("linkedin_connections")
    .select("id, person_urn, access_token_enc, token_expires_at, status, consecutive_failures")
    .eq("user_id", userId)
    .eq("app", app)
    .maybeSingle();
  if (!data) return null;
  if (data.status === "revoked") return null;
  if (new Date(data.token_expires_at).getTime() <= Date.now()) return null;
  return {
    id: data.id as string,
    personUrn: data.person_urn as string,
    token: decryptSecret(data.access_token_enc as string, env.tokenKey()),
    consecutiveFailures: (data.consecutive_failures as number) ?? 0,
  };
}

/** Revoke at LinkedIn (best effort) and delete our copy of the token. */
export async function disconnect(admin: AdminSupabase, userId: string) {
  const { data } = await admin.from("linkedin_connections").select("app, access_token_enc").eq("user_id", userId);
  for (const row of data ?? []) {
    try {
      await revokeToken(decryptSecret(row.access_token_enc as string, env.tokenKey()));
    } catch {
      /* token may already be invalid */
    }
  }
  await admin.from("linkedin_connections").delete().eq("user_id", userId);
  // Scheduled posts can't go out without a connection: move them back to approved
  await admin.from("drafts").update({ status: "approved", scheduled_for: null }).eq("user_id", userId).eq("status", "scheduled");
  await admin.from("audit_log").insert({ user_id: userId, actor: "user", action: "linkedin.disconnected", target: null });
}
