"use server";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { configured } from "@/lib/env";
import { attempt, runAndRedirect, str } from "@/lib/flash";
import { checkLimit } from "@/lib/plans";
import { generateDrafts } from "@/lib/services/drafts";
import { generateTopicDraft } from "@/lib/services/research";
import { runDraftFactCheck } from "@/lib/services/factcheck";
import { getLinkedInProfile, runProfileCheck } from "@/lib/services/profile";
import { canApprove, hasProfileContent } from "@/lib/profile";
import { publishDraft } from "@/lib/services/publish";
import { requireUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { topicKey, parseList } from "@/lib/text";
import { wallClockToUtc } from "@/lib/time";
import { assertWithinLimit, getUsage, recordLlm } from "@/lib/usage";
import { generateJson } from "@/lib/ai/openai";
import { QUICK_EDIT_SYSTEM, voiceBlock } from "@/lib/ai/prompts";
import { checkQuickEdit, QUICK_EDITS, type QuickEditKind } from "@/lib/editor";

const LIST = "/dashboard/drafts";
const one = (id: string) => `/dashboard/drafts/${id}`;

/** Fact-check + profile-alignment check after every create/edit (both server-written). */
async function factCheckOrNote(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], userId: string, id: string) {
  if (!configured.serviceRole()) return " Checks need SUPABASE_SERVICE_ROLE_KEY, so they were skipped.";
  const a = await runProfileCheck(supabase, userId, id);
  const g = await runDraftFactCheck(supabase, userId, id);
  const fc = g.factcheck_status === "pass" ? " Fact-check passed." : g.factcheck_status === "warn" ? " Some claims need proof." : " A claim contradicts your sources.";
  const pc = !a ? " Import your LinkedIn profile to run the profile check." : a.verdict === "aligned" ? " Fits your profile." : a.verdict === "off_topic" ? ` Off-topic for your profile: ${a.reason}` : ` Off-tone for your profile: ${a.reason}`;
  return fc + pc;
}

export async function generateAction(fd: FormData) {
  await runAndRedirect(LIST, async () => {
    const { supabase, profile } = await requireUser();
    const r = await generateDrafts(supabase, profile, { freshAngle: str(fd, "fresh_angle") || undefined });
    if (!r.ok) throw new Error(r.freshAnglePrompt);
    return `Drafted 2 variants on "${r.topic}". Pick one, edit, then approve.`;
  });
}

/** "Draft from a topic": research the exact topic on the web, then draft about it only. */
export async function generateTopicAction(fd: FormData) {
  const topic = str(fd, "topic");
  const r = await attempt(`${LIST}?topic=${encodeURIComponent(topic.slice(0, 200))}#topic`, async () => {
    const { supabase, profile } = await requireUser();
    return generateTopicDraft(supabase, profile, topic);
  });
  const note = r.warnings.length ? ` Heads-up: ${r.warnings[0]}.` : "";
  redirect(`${one(r.draftIds[0])}?ok=${encodeURIComponent(`Researched "${r.topic}" (${r.findings} sourced findings) and drafted ${r.draftIds.length} variant${r.draftIds.length === 1 ? "" : "s"}. Check the sources, then approve.${note}`.slice(0, 300))}`);
}

export async function createManualDraft(fd: FormData) {
  await runAndRedirect(LIST, async () => {
    const { supabase, user } = await requireUser();
    const body = str(fd, "body");
    if (!body) throw new Error("Write something first.");
    const topic = str(fd, "topic") || body.split("\n")[0].slice(0, 120);
    const { data, error } = await supabase
      .from("drafts")
      .insert({
        user_id: user.id,
        hook: str(fd, "hook"),
        body,
        pillar_id: str(fd, "pillar_id") || null,
        format_id: str(fd, "format_id") || null,
        topic_text: topic,
        topic_key: topicKey(topic),
        status: "drafted",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    await factCheckOrNote(supabase, user.id, data.id);
    redirect(one(data.id));
  });
}

export async function saveDraft(fd: FormData) {
  const id = str(fd, "id");
  await runAndRedirect(one(id), async () => {
    const { supabase, user } = await requireUser();
    const { data: before } = await supabase.from("drafts").select("hook, body").eq("id", id).single();
    if (!before) throw new Error("Draft not found");
    const hook = str(fd, "hook");
    const body = str(fd, "body");
    const articleUrl = str(fd, "article_url");
    if (articleUrl && !/^https:\/\//.test(articleUrl)) throw new Error("Article link must start with https://");
    const { error } = await supabase
      .from("drafts")
      .update({ hook, body, hashtags: parseList(str(fd, "hashtags")).map((h) => h.replace(/^#/, "")).slice(0, 5), article_url: articleUrl || null })
      .eq("id", id);
    if (error) throw new Error(error.message);
    const beforeText = `${before.hook}\n\n${before.body}`;
    const afterText = `${hook}\n\n${body}`;
    if (beforeText !== afterText) await supabase.from("draft_edits").insert({ user_id: user.id, draft_id: id, before_text: beforeText, after_text: afterText });
    return "Saved." + (await factCheckOrNote(supabase, user.id, id));
  });
}

export async function recheckDraft(fd: FormData) {
  const id = str(fd, "id");
  await runAndRedirect(one(id), async () => {
    const { supabase, user } = await requireUser();
    return "Re-checked." + (await factCheckOrNote(supabase, user.id, id));
  });
}

async function setStatus(fd: FormData, status: string, msg: string, extra: Record<string, unknown> = {}) {
  const id = str(fd, "id");
  await runAndRedirect(one(id), async () => {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("drafts").update({ status, ...extra }).eq("id", id);
    if (error) throw new Error(error.message.replace(/^.*?: /, ""));
    return msg;
  });
}

export async function approveDraft(fd: FormData) {
  const id = str(fd, "id");
  // Friendly pre-check (the DB trigger and publish.ts enforce the same gate)
  await attempt(one(id), async () => {
    const { supabase, user } = await requireUser();
    const { data: d } = await supabase.from("drafts").select("status, factcheck_status, profile_check").eq("id", id).single();
    if (!d) throw new Error("Draft not found");
    const gate = canApprove(d, hasProfileContent(await getLinkedInProfile(supabase, user.id)));
    if (!gate.ok) throw new Error(gate.reason ?? "This draft can't be approved yet.");
  });
  await setStatus(fd, "approved", "Approved. Your approval (exact text and time) is in the audit log. Now publish, schedule or copy it.");
}
export async function unapproveDraft(fd: FormData) {
  await setStatus(fd, "ready", "Approval removed.");
}
export async function rejectDraft(fd: FormData) {
  await setStatus(fd, "rejected", "Draft rejected.");
}
export async function restoreDraft(fd: FormData) {
  await setStatus(fd, "drafted", "Draft restored.");
}
export async function unscheduleDraft(fd: FormData) {
  await setStatus(fd, "approved", "Unscheduled. The post stays approved.");
}

export async function scheduleDraft(fd: FormData) {
  const id = str(fd, "id");
  await runAndRedirect(one(id), async () => {
    const { supabase, profile } = await requireUser();
    if (profile.paused) throw new Error("Publishing is paused. Resume it in Settings first.");
    const usage = await getUsage(supabase, profile);
    const lim = checkLimit(profile.plan, "api_publish", { ...usage, publishedToday: 0 }, profile.daily_post_cap);
    if (!lim.ok) throw new Error(lim.reason);
    const { count } = await supabase.from("linkedin_connections").select("id", { count: "exact", head: true }).eq("user_id", profile.id).eq("status", "active");
    if (!count) throw new Error("Connect LinkedIn in Settings before scheduling.");
    const when = wallClockToUtc(str(fd, "when"), profile.timezone);
    if (when.getTime() < Date.now() + 60_000) throw new Error("Pick a time at least a minute from now.");
    const { error } = await supabase.from("drafts").update({ status: "scheduled", scheduled_for: when.toISOString() }).eq("id", id);
    if (error) throw new Error(error.message.replace(/^.*?: /, ""));
    return `Scheduled for the time you chose (${str(fd, "when").replace("T", " ")} ${profile.timezone}).`;
  });
}

export async function publishNowAction(fd: FormData) {
  const id = str(fd, "id");
  await runAndRedirect(one(id), async () => {
    const { supabase } = await requireUser();
    // Ownership check through RLS before using the service role
    const { data } = await supabase.from("drafts").select("id").eq("id", id).single();
    if (!data) throw new Error("Draft not found");
    const r = await publishDraft(createAdminClient(), id, { trigger: "now" });
    if (!r.ok) throw new Error(r.message);
    return "Published to LinkedIn.";
  });
}

export async function markPostedAction(fd: FormData) {
  const id = str(fd, "id");
  await runAndRedirect(one(id), async () => {
    const { supabase } = await requireUser();
    const url = str(fd, "post_url");
    const { error } = await supabase.rpc("mark_published_manually", { p_draft_id: id, p_post_url: url || null });
    if (error) throw new Error(error.message);
    return "Marked as posted. Log its stats in Analytics after 24h.";
  });
}

export async function deleteDraft(fd: FormData) {
  await runAndRedirect(LIST, async () => {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("drafts").delete().eq("id", str(fd, "id"));
    if (error) throw new Error(error.message);
    return "Draft deleted.";
  });
}

export async function attachImage(fd: FormData) {
  const id = str(fd, "id");
  await runAndRedirect(one(id), async () => {
    const { supabase, profile } = await requireUser();
    const lim = checkLimit(profile.plan, "image", await getUsage(supabase, profile));
    if (!lim.ok) throw new Error(lim.reason);
    const file = fd.get("image");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose an image.");
    if (!["image/jpeg", "image/png", "image/gif"].includes(file.type)) throw new Error("Use a JPG, PNG or GIF.");
    if (file.size > 5 * 1024 * 1024) throw new Error("Max 5 MB.");
    const ext = file.type.split("/")[1].replace("jpeg", "jpg");
    const path = `${profile.id}/${randomUUID()}.${ext}`;
    const up = await supabase.storage.from("media").upload(path, file, { contentType: file.type });
    if (up.error) throw new Error(up.error.message);
    const { error } = await supabase.from("drafts").update({ media_path: path }).eq("id", id);
    if (error) throw new Error(error.message);
    return "Image attached. Changes reset approval." + (await factCheckOrNote(supabase, profile.id, id));
  });
}

export async function removeImage(fd: FormData) {
  const id = str(fd, "id");
  await runAndRedirect(one(id), async () => {
    const { supabase, user } = await requireUser();
    const { data } = await supabase.from("drafts").select("media_path").eq("id", id).single();
    if (data?.media_path) await supabase.storage.from("media").remove([data.media_path]);
    await supabase.from("drafts").update({ media_path: null }).eq("id", id);
    return "Image removed." + (await factCheckOrNote(supabase, user.id, id));
  });
}

/** One-click AI edit (tighten hook / shorter / plainer). Discards rewrites that add numbers or citations, then re-runs both checks. */
export async function quickEditDraft(fd: FormData) {
  const id = str(fd, "id");
  const kind = str(fd, "kind") as QuickEditKind;
  await runAndRedirect(one(id), async () => {
    if (!(kind in QUICK_EDITS)) throw new Error("Unknown edit.");
    if (!configured.ai()) throw new Error("Quick edits need OPENAI_API_KEY. You can still edit the text yourself.");
    const { supabase, user, profile } = await requireUser();
    const { data: d } = await supabase.from("drafts").select("hook, body, status").eq("id", id).single();
    if (!d) throw new Error("Draft not found");
    if (d.status === "published") throw new Error("Published posts can't be edited.");
    await assertWithinLimit(supabase, profile, "llm");
    const { data: voice } = await supabase.from("voice_profiles").select("*").eq("user_id", user.id).maybeSingle();
    const r = await generateJson<{ hook?: string; body?: string }>({
      system: QUICK_EDIT_SYSTEM,
      prompt: [
        `EDIT: ${QUICK_EDITS[kind].instruction}`,
        voiceBlock({ style_summary: voice?.style_summary, dont_words: voice?.dont_words, emoji_policy: voice?.emoji_policy }),
        `HOOK:\n${d.hook}`,
        `BODY:\n${d.body}`,
      ].join("\n\n"),
    });
    await recordLlm(supabase, user.id, "draft");
    const hook = (kind === "shorter" || kind === "plainer" ? (r.hook ?? d.hook) : (r.hook ?? "")).trim();
    const body = (kind === "tighten_hook" ? d.body : (r.body ?? "")).trim();
    const before = `${d.hook}\n\n${d.body}`;
    const after = `${hook}\n\n${body}`;
    const ok = checkQuickEdit(before, after);
    if (!ok.ok) throw new Error(ok.reason);
    if (!hook && !body) throw new Error("The rewrite came back empty.");
    const { error } = await supabase.from("drafts").update({ hook, body }).eq("id", id);
    if (error) throw new Error(error.message);
    if (before !== after) await supabase.from("draft_edits").insert({ user_id: user.id, draft_id: id, before_text: before, after_text: after });
    return `${QUICK_EDITS[kind].label}: done.` + (await factCheckOrNote(supabase, user.id, id));
  });
}
