import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { configured } from "../env";
import { generateJson } from "../ai/openai";
import { ALIGN_SYSTEM, TOPICS_SYSTEM } from "../ai/prompts";
import { heuristicAlignment, heuristicTopics, hasProfileContent, normalizeVerdict, type Alignment, type LinkedInProfile } from "../profile";
import { createAdminClient } from "../supabase/admin";
import type { Profile } from "../types";
import { assertWithinLimit, recordLlm } from "../usage";

export type StoredLinkedInProfile = LinkedInProfile & {
  user_id: string;
  topics_source: "llm" | "heuristic" | "manual" | null;
  import_source: "export" | "manual";
  imported_at: string;
  updated_at: string;
};

export async function getLinkedInProfile(supabase: SupabaseClient, userId: string): Promise<StoredLinkedInProfile | null> {
  const { data } = await supabase.from("linkedin_profiles").select("*").eq("user_id", userId).maybeSingle();
  return (data as StoredLinkedInProfile | null) ?? null;
}

async function deriveTopics(supabase: SupabaseClient, profile: Profile, p: LinkedInProfile): Promise<{ topics: string[]; source: "llm" | "heuristic" }> {
  const fallback = { topics: heuristicTopics(p), source: "heuristic" as const };
  if (!configured.ai()) return fallback;
  try {
    await assertWithinLimit(supabase, profile, "llm");
    const r = await generateJson<{ topics: string[] }>({
      system: TOPICS_SYSTEM,
      prompt: `HEADLINE: ${p.headline ?? ""}\nABOUT: ${(p.about ?? "").slice(0, 3000)}\nRECENT POSTS:\n${p.recent_posts.slice(0, 10).map((x, i) => `--- ${i + 1}\n${x.slice(0, 800)}`).join("\n")}`,
    });
    await recordLlm(supabase, profile.id, "profile");
    const topics = (r.topics ?? []).map((t) => String(t).trim().toLowerCase().slice(0, 60)).filter(Boolean).slice(0, 8);
    return topics.length ? { topics, source: "llm" } : fallback;
  } catch {
    return fallback;
  }
}

/** Save the imported/pasted profile, derive topics, seed voice samples if empty, then re-check open drafts. */
export async function saveLinkedInProfile(
  supabase: SupabaseClient,
  profile: Profile,
  input: { headline: string | null; about: string | null; recent_posts: string[]; topics?: string[]; import_source: "export" | "manual" },
) {
  const base: LinkedInProfile = {
    headline: input.headline?.trim().slice(0, 500) || null,
    about: input.about?.trim().slice(0, 5000) || null,
    recent_posts: input.recent_posts.map((x) => x.trim().slice(0, 3000)).filter((x) => x.length >= 20).slice(0, 20),
    topics: [],
  };
  if (!hasProfileContent(base)) throw new Error("Add at least a headline, an About section or a few posts.");
  let topicsSource: "llm" | "heuristic" | "manual";
  if (input.topics?.length) {
    base.topics = input.topics.map((t) => t.trim().toLowerCase().slice(0, 60)).filter(Boolean).slice(0, 12);
    topicsSource = "manual";
  } else {
    const d = await deriveTopics(supabase, profile, base);
    base.topics = d.topics;
    topicsSource = d.source;
  }
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("linkedin_profiles")
    .upsert({ user_id: profile.id, ...base, topics_source: topicsSource, import_source: input.import_source, imported_at: now, updated_at: now }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);

  // Imported posts make good voice samples when the user hasn't pasted any yet
  let seededSamples = 0;
  if (base.recent_posts.length) {
    const { data: v } = await supabase.from("voice_profiles").select("sample_posts").eq("user_id", profile.id).maybeSingle();
    if (!((v?.sample_posts as string[] | undefined)?.length)) {
      const samples = base.recent_posts.slice(0, 10);
      await supabase.from("voice_profiles").upsert({ user_id: profile.id, sample_posts: samples, updated_at: now }, { onConflict: "user_id" });
      seededSamples = samples.length;
    }
  }

  const rechecked = await recheckOpenDrafts(supabase, profile.id);
  return { topics: base.topics, topicsSource, posts: base.recent_posts.length, seededSamples, rechecked };
}

/** Alignment verdict for a draft text (LLM when configured, heuristic otherwise or on error). */
export async function checkAlignment(
  supabase: SupabaseClient,
  userId: string,
  text: string,
  p: LinkedInProfile,
  opts: { pillars?: string[]; useLlm?: boolean } = {},
): Promise<Alignment> {
  const heuristic = heuristicAlignment(text, p, opts.pillars ?? []);
  if (!(opts.useLlm ?? true) || !configured.ai()) return heuristic;
  try {
    const { data: prof } = await supabase.from("profiles").select("*").eq("id", userId).single();
    if (prof) await assertWithinLimit(supabase, prof as Profile, "llm");
    const r = await generateJson<{ verdict: string; reason: string }>({
      system: ALIGN_SYSTEM,
      prompt: [
        `HEADLINE: ${p.headline ?? ""}`,
        `ABOUT: ${(p.about ?? "").slice(0, 2000)}`,
        `USUAL TOPICS: ${p.topics.join(", ")}`,
        opts.pillars?.length ? `CONTENT PILLARS THE AUTHOR CHOSE: ${opts.pillars.join(", ")}` : "",
        `PAST POSTS:\n${p.recent_posts.slice(0, 5).map((x, i) => `--- ${i + 1}\n${x.slice(0, 700)}`).join("\n")}`,
        `DRAFT:\n${text}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
    });
    await recordLlm(supabase, userId, "align");
    const verdict = normalizeVerdict(r.verdict);
    if (!verdict) return heuristic;
    return { verdict, reason: String(r.reason ?? "").slice(0, 300) || heuristic.reason, source: "llm" };
  } catch {
    return heuristic;
  }
}

const CHECKABLE = ["drafted", "ready", "needs_proof", "idea", "failed"];

/** Compute + persist the profile check for one draft (server-only write). No profile -> cleared check. */
export async function runProfileCheck(supabase: SupabaseClient, userId: string, draftId: string, opts: { useLlm?: boolean } = {}) {
  const { data: draft } = await supabase.from("drafts").select("id, hook, body, hashtags, status").eq("id", draftId).single();
  if (!draft) throw new Error("Draft not found");
  if (!CHECKABLE.includes(draft.status)) return null;
  const p = await getLinkedInProfile(supabase, userId);
  const admin = createAdminClient();
  if (!p || !hasProfileContent(p)) {
    await admin.from("drafts").update({ profile_check: null, profile_check_reason: "Import your LinkedIn profile to run this check.", profile_checked_at: null }).eq("id", draftId).eq("user_id", userId);
    return null;
  }
  const { data: pillars } = await supabase.from("pillars").select("name, description").eq("user_id", userId).eq("active", true);
  const text = `${draft.hook}\n\n${draft.body}\n${(draft.hashtags as string[]).map((h) => `#${h}`).join(" ")}`;
  const a = await checkAlignment(supabase, userId, text, p, { pillars: (pillars ?? []).map((x) => x.name), useLlm: opts.useLlm });
  const { error } = await admin
    .from("drafts")
    .update({ profile_check: a.verdict, profile_check_reason: a.reason, profile_checked_at: new Date().toISOString() })
    .eq("id", draftId)
    .eq("user_id", userId)
    .in("status", CHECKABLE);
  if (error) throw new Error(error.message);
  return a;
}

/** After the profile changes, refresh checks on drafts that are still open (LLM for the newest few). */
export async function recheckOpenDrafts(supabase: SupabaseClient, userId: string): Promise<number> {
  if (!configured.serviceRole()) return 0;
  const { data } = await supabase.from("drafts").select("id").eq("user_id", userId).in("status", CHECKABLE).order("updated_at", { ascending: false }).limit(50);
  let n = 0;
  for (const [i, d] of (data ?? []).entries()) {
    try {
      await runProfileCheck(supabase, userId, d.id, { useLlm: i < 5 });
      n++;
    } catch {
      /* keep going */
    }
  }
  return n;
}
