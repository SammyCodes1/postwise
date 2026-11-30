import "server-only";
import { configured } from "../env";
import { buildCommentary, LINKEDIN_MAX_COMMENTARY, postUrlFromUrn } from "../linkedin/text";
import { createPost, LinkedInApiError, uploadImage } from "../linkedin/api";
import { checkLimit, type Usage } from "../plans";
import { decideAfterPublish } from "../safety";
import type { AdminSupabase } from "../supabase/admin";
import { localDayBounds } from "../time";
import type { Draft, Profile } from "../types";
import { getAccessToken } from "./linkedin";

export type PublishOutcome = { ok: true; urn: string; url: string } | { ok: false; message: string; retry?: boolean };

async function publishedToday(admin: AdminSupabase, profile: Profile): Promise<number> {
  const day = localDayBounds(new Date(), profile.timezone);
  const { count } = await admin
    .from("publications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", profile.id)
    .eq("published_via", "api")
    .is("error", null)
    .gte("published_at", day.start.toISOString())
    .lt("published_at", day.end.toISOString());
  return count ?? 0;
}

/**
 * Publish ONE approved draft via the official Posts API (w_member_social).
 * Callers: "Publish now" (user click) and /api/publish-due (user-scheduled).
 * Enforces: approval + passing fact-check, kill switch, plan, daily cap, token health.
 */
export async function publishDraft(admin: AdminSupabase, draftId: string, opts: { trigger: "now" | "schedule" }): Promise<PublishOutcome> {
  if (!configured.linkedin()) return { ok: false, message: "LinkedIn is not configured yet." };

  const { data: d } = await admin.from("drafts").select("*").eq("id", draftId).single();
  const draft = d as Draft | null;
  if (!draft) return { ok: false, message: "Draft not found" };
  const { data: p } = await admin.from("profiles").select("*").eq("id", draft.user_id).single();
  const profile = p as Profile | null;
  if (!profile) return { ok: false, message: "Profile not found" };

  // Human-in-the-loop: only approved (or user-scheduled) posts with a passing fact-check
  if (!draft.approved_at || !["approved", "scheduled"].includes(draft.status)) return { ok: false, message: "Only approved posts can be published." };
  if (draft.factcheck_status !== "pass") return { ok: false, message: "Fact-check must pass before publishing." };
  if (opts.trigger === "schedule" && (draft.status !== "scheduled" || !draft.scheduled_for || new Date(draft.scheduled_for) > new Date())) {
    return { ok: false, message: "Not due yet." };
  }
  if (profile.paused) return { ok: false, message: "Publishing is paused for this account." };

  const usage: Usage = { draftsThisWeek: 0, sources: 0, copilotThisMonth: 0, llmCallsThisWeek: 0, publishedToday: await publishedToday(admin, profile) };
  const limit = checkLimit(profile.plan, "api_publish", usage, profile.daily_post_cap);
  if (!limit.ok) return { ok: false, message: limit.reason };

  const conn = await getAccessToken(admin, profile.id);
  if (!conn) {
    if (opts.trigger === "schedule") {
      await admin.from("drafts").update({ status: "approved", scheduled_for: null, last_error: "LinkedIn connection expired. Reconnect, then schedule again." }).eq("id", draft.id);
      await admin.from("safety_events").insert({ user_id: profile.id, type: "token_expired", detail: "Scheduled post held: no valid LinkedIn token", action_taken: "notified" });
    }
    return { ok: false, message: "Connect (or reconnect) LinkedIn first." };
  }

  const commentary = buildCommentary(draft);
  if (commentary.length > LINKEDIN_MAX_COMMENTARY) return { ok: false, message: "Post is longer than LinkedIn's 3,000 character limit." };

  let result: { ok: true; urn: string; status: number } | { ok: false; status: number; message: string };
  try {
    let imageUrn: string | null = null;
    if (draft.media_path) {
      const img = await admin.storage.from("media").download(draft.media_path);
      if (img.error || !img.data) throw new LinkedInApiError(0, "Could not read the attached image");
      imageUrn = await uploadImage({ accessToken: conn.token, ownerUrn: conn.personUrn, bytes: await img.data.arrayBuffer(), contentType: img.data.type || "image/jpeg" });
    }
    const r = await createPost({
      accessToken: conn.token,
      authorUrn: conn.personUrn,
      commentary,
      imageUrn,
      article: draft.article_url ? { url: draft.article_url, title: draft.hook.slice(0, 200) } : null,
    });
    result = { ok: true, urn: r.urn, status: r.status };
  } catch (e) {
    const status = e instanceof LinkedInApiError ? e.status : 0;
    result = { ok: false, status, message: e instanceof Error ? e.message : "Unknown error" };
  }

  const decision = decideAfterPublish(result.ok ? { ok: true } : result, conn.consecutiveFailures);

  if (result.ok) {
    const url = result.urn ? postUrlFromUrn(result.urn) : null;
    const { data: pub } = await admin
      .from("publications")
      .insert({ user_id: profile.id, draft_id: draft.id, linkedin_post_urn: result.urn || null, post_url: url, published_via: "api", api_response_code: result.status })
      .select("id")
      .single();
    await admin.from("drafts").update({ status: "published", last_error: null }).eq("id", draft.id);
    await admin.from("rotation_log").insert({
      user_id: profile.id,
      draft_id: draft.id,
      pillar_id: draft.pillar_id,
      format_id: draft.format_id,
      topic_key: draft.topic_key,
      topic_text: draft.topic_text,
      published_at: new Date().toISOString(),
    });
    await admin.from("linkedin_connections").update({ consecutive_failures: 0, last_error: null, status: "active" }).eq("id", conn.id);
    await admin.from("audit_log").insert({ user_id: profile.id, actor: opts.trigger === "now" ? "user" : "system", action: "post.published", target: pub?.id ?? draft.id, detail: { urn: result.urn, trigger: opts.trigger } });
    return { ok: true, urn: result.urn, url: url ?? "" };
  }

  // Failure path: safety rules
  await admin.from("publications").insert({ user_id: profile.id, draft_id: draft.id, published_via: "api", api_response_code: result.status || null, error: result.message.slice(0, 500) });
  await admin
    .from("drafts")
    .update(
      decision.draftStatus === "scheduled"
        ? { scheduled_for: decision.retryAt?.toISOString(), last_error: decision.message }
        : { status: "failed", scheduled_for: null, last_error: decision.message },
    )
    .eq("id", draft.id);
  await admin
    .from("linkedin_connections")
    .update({
      consecutive_failures: decision.eventType === "api_429" ? conn.consecutiveFailures : conn.consecutiveFailures + 1,
      last_error: decision.message.slice(0, 500),
      ...(decision.connectionStatus ? { status: decision.connectionStatus } : {}),
    })
    .eq("id", conn.id);
  if (decision.eventType) {
    await admin.from("safety_events").insert({ user_id: profile.id, type: decision.eventType, detail: decision.message.slice(0, 500), action_taken: decision.action });
  }
  if (decision.pauseUser) {
    await admin.from("profiles").update({ paused: true, paused_reason: decision.message.slice(0, 300) }).eq("id", profile.id);
    // Hold every other scheduled post until the user reviews
    await admin.from("drafts").update({ status: "approved", scheduled_for: null, last_error: "Held: account paused by safety rules" }).eq("user_id", profile.id).eq("status", "scheduled");
  }
  return { ok: false, message: decision.message, retry: decision.draftStatus === "scheduled" };
}

/** Called by pg_cron every minute. Publishes due, approved, scheduled drafts. */
export async function publishDue(admin: AdminSupabase, now = new Date(), limit = 25) {
  const { data } = await admin
    .from("drafts")
    .select("id")
    .eq("status", "scheduled")
    .lte("scheduled_for", now.toISOString())
    .order("scheduled_for", { ascending: true })
    .limit(limit);
  const results: { id: string; ok: boolean; message?: string }[] = [];
  for (const row of data ?? []) {
    const r = await publishDraft(admin, row.id, { trigger: "schedule" });
    results.push({ id: row.id, ok: r.ok, message: r.ok ? undefined : r.message });
    if (!r.ok && /Daily cap/.test(r.message)) {
      // Over cap: hold it for the user to pick a new time (we never choose times for them)
      await admin.from("drafts").update({ status: "approved", scheduled_for: null, last_error: "Daily cap reached. Pick a new time." }).eq("id", row.id);
    }
    if (!r.ok && /paused/i.test(r.message)) {
      await admin.from("drafts").update({ status: "approved", scheduled_for: null, last_error: "Held: account paused" }).eq("id", row.id);
    }
  }
  return results;
}
