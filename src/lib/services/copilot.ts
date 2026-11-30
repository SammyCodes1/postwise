import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { configured } from "../env";
import { generateJson } from "../ai/gemini";
import { COMMENT_SYSTEM, OUTREACH_SYSTEM, factsBlock, voiceBlock } from "../ai/prompts";
import { classifyCommentHeuristic, type CommentLabel } from "../copilot";
import type { Profile } from "../types";
import { assertWithinLimit, recordLlm } from "../usage";
import { checkText } from "./factcheck";

async function voiceAndFacts(supabase: SupabaseClient, userId: string) {
  const [{ data: v }, { data: facts }] = await Promise.all([
    supabase.from("voice_profiles").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("source_facts").select("fact_text").eq("user_id", userId).eq("user_confirmed", true).limit(30),
  ]);
  return {
    voice: voiceBlock({ style_summary: v?.style_summary, audience: v?.audience, dont_words: v?.dont_words, emoji_policy: v?.emoji_policy, tone: v?.tone }),
    facts: factsBlock((facts ?? []) as { fact_text: string }[]),
  };
}

/** Paste-in comment assist: label + 2 reply drafts + fact-check of replies. */
export async function assistComment(supabase: SupabaseClient, profile: Profile, input: { comment: string; url?: string; publicationId?: string }) {
  let label: CommentLabel = classifyCommentHeuristic(input.comment);
  let replies: string[] = [];
  let note: string | null = null;
  if (configured.gemini()) {
    await assertWithinLimit(supabase, profile, "copilot");
    const ctx = await voiceAndFacts(supabase, profile.id);
    const r = await generateJson<{ label: CommentLabel; replies: string[] }>({
      system: COMMENT_SYSTEM,
      prompt: `${ctx.voice}\n\n${ctx.facts}\n\nCOMMENT ON MY POST:\n${input.comment.slice(0, 3000)}`,
      temperature: 0.6,
    });
    await recordLlm(supabase, profile.id, "comment");
    if (["genuine", "question", "spam", "hostile", "offer"].includes(r.label)) label = r.label;
    replies = (r.replies ?? []).map((x) => String(x).replace(/\s?\[F\d+\]/g, "")).slice(0, 2);
    // Fact-check replies too (plan §5.8); drop replies with contradicted claims
    const checked: string[] = [];
    for (const reply of replies) {
      const claims = await checkText(supabase, profile.id, reply, { useLlm: false });
      if (claims.some((c) => c.verdict === "contradicted")) note = "One reply was dropped because it contradicted your sources.";
      else checked.push(reply);
    }
    replies = checked;
  } else {
    note = "AI replies need GEMINI_API_KEY. The label below comes from the offline classifier.";
  }
  const { data, error } = await supabase
    .from("comment_assists")
    .insert({
      user_id: profile.id,
      publication_id: input.publicationId || null,
      comment_text: input.comment.slice(0, 5000),
      comment_url: input.url || null,
      label,
      reply_drafts: replies,
      status: replies.length ? "drafted" : "new",
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: data.id as string, label, replies, note };
}

/** Paste-in outreach: comment drafts for someone else's post. Copy-only. */
export async function draftOutreach(supabase: SupabaseClient, profile: Profile, input: { postText: string; targetId?: string }) {
  if (!configured.gemini()) throw new Error("Outreach drafts need GEMINI_API_KEY.");
  await assertWithinLimit(supabase, profile, "copilot");
  const ctx = await voiceAndFacts(supabase, profile.id);
  const r = await generateJson<{ comments: string[] }>({
    system: OUTREACH_SYSTEM,
    prompt: `${ctx.voice}\n\n${ctx.facts}\n\nTHEIR POST:\n${input.postText.slice(0, 5000)}`,
    temperature: 0.7,
  });
  await recordLlm(supabase, profile.id, "outreach");
  const comments = (r.comments ?? []).map((c) => String(c).replace(/\s?\[F\d+\]/g, "")).slice(0, 3);
  const { data, error } = await supabase
    .from("outreach_drafts")
    .insert({ user_id: profile.id, engage_target_id: input.targetId || null, source_post_text: input.postText.slice(0, 5000), comment_drafts: comments })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  if (input.targetId) await supabase.from("engage_targets").update({ last_engaged_at: new Date().toISOString() }).eq("id", input.targetId);
  return { id: data.id as string, comments };
}
