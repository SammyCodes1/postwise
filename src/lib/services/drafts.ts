import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { configured, NotConfiguredError } from "../env";
import { embed, generateJson } from "../ai/openai";
import { DRAFT_SYSTEM, IDEAS_SYSTEM, factsBlock, voiceBlock } from "../ai/prompts";
import { fromPgVector, lexicalEmbedding, cosine, toPgVector } from "../embeddings";
import { pickNext, type Candidate, type RotationEntry } from "../rotation";
import { keywordOverlap, topicKey } from "../text";
import { extractFactTags, stripFactTags } from "../factcheck/heuristic";
import type { Format, Pillar, Profile } from "../types";
import { assertWithinLimit, recordLlm } from "../usage";
import { runDraftFactCheck } from "./factcheck";
import { getLinkedInProfile, runProfileCheck } from "./profile";
import { profileBlock } from "../profile";

const DAY = 86_400_000;

export async function loadRotationLog(supabase: SupabaseClient, userId: string): Promise<RotationEntry[]> {
  const since = new Date(Date.now() - 15 * DAY).toISOString();
  const [{ data: log }, { data: queued }] = await Promise.all([
    supabase.from("rotation_log").select("pillar_id, format_id, topic_key, topic_text, topic_embedding, published_at").eq("user_id", userId).gte("published_at", since),
    // Approved/scheduled posts count too, so we don't queue two of the same
    supabase
      .from("drafts")
      .select("pillar_id, format_id, topic_key, topic_text, topic_embedding, scheduled_for, approved_at")
      .eq("user_id", userId)
      .in("status", ["approved", "scheduled"]),
  ]);
  const entries: RotationEntry[] = (log ?? []).map((r) => ({
    pillarId: r.pillar_id,
    formatId: r.format_id,
    topicKey: r.topic_key,
    topicText: r.topic_text,
    topicEmbedding: fromPgVector(r.topic_embedding),
    publishedAt: new Date(r.published_at),
  }));
  for (const d of queued ?? []) {
    entries.push({
      pillarId: d.pillar_id,
      formatId: d.format_id,
      topicKey: d.topic_key,
      topicText: d.topic_text,
      topicEmbedding: fromPgVector(d.topic_embedding),
      publishedAt: new Date(d.scheduled_for ?? d.approved_at ?? Date.now()),
    });
  }
  return entries;
}

type Idea = { pillar: string; format: string; topic: string };

/** Generate one idea through the rotation engine and draft 2 variants (plan §5.3). */
export async function generateDrafts(supabase: SupabaseClient, profile: Profile, opts: { freshAngle?: string } = {}) {
  if (!configured.ai()) throw new NotConfiguredError("OpenAI (AI drafting)");
  await assertWithinLimit(supabase, profile, "draft");

  const [{ data: pillars }, { data: formats }, { data: facts }, { data: voice }, liProfile] = await Promise.all([
    supabase.from("pillars").select("*").eq("user_id", profile.id).eq("active", true),
    supabase.from("formats").select("*").eq("requires_media", false),
    supabase.from("source_facts").select("id, fact_text, fact_type, origin, source_url").eq("user_id", profile.id).order("user_confirmed", { ascending: false }).limit(200),
    supabase.from("voice_profiles").select("*").eq("user_id", profile.id).maybeSingle(),
    getLinkedInProfile(supabase, profile.id),
  ]);
  const P = (pillars ?? []) as Pillar[];
  const F = (formats ?? []) as Format[];
  if (P.length === 0) throw new Error("Add at least one content pillar first (Voice → Pillars).");
  const allFacts = (facts ?? []) as { id: string; fact_text: string; fact_type: string; origin?: string; source_url?: string | null }[];

  // 1) Ideas -> candidates
  let ideas: Idea[];
  if (opts.freshAngle?.trim()) {
    ideas = P.flatMap((p) => F.slice(0, 4).map((f) => ({ pillar: p.name, format: f.key, topic: opts.freshAngle!.trim() })));
  } else {
    const r = await generateJson<{ ideas: Idea[] }>({
      system: IDEAS_SYSTEM,
      prompt: `${profileBlock(liProfile)}\nPILLARS: ${P.map((p) => `${p.name}${p.description ? ` (${p.description})` : ""}`).join("; ")}\nFORMATS: ${F.map((f) => f.key).join(", ")}\n${factsBlock(allFacts.slice(0, 40))}`,
      temperature: 0.9,
    });
    await recordLlm(supabase, profile.id, "draft");
    ideas = r.ideas ?? [];
  }
  const candidates: Candidate[] = ideas
    .map((i) => ({
      pillarId: P.find((p) => p.name.toLowerCase() === String(i.pillar).toLowerCase())?.id ?? P[0].id,
      formatId: F.find((f) => f.key === i.format)?.id ?? null,
      topicText: String(i.topic ?? "").slice(0, 300),
    }))
    .filter((c) => c.topicText && c.formatId);

  // 2) Rotation (14-day rules)
  const log = await loadRotationLog(supabase, profile.id);
  const picked = pickNext(candidates, P, log);
  if (!picked.ok) return { ok: false as const, freshAnglePrompt: picked.freshAnglePrompt, rejected: picked.rejected.length };

  const cand = picked.candidate;
  const format = F.find((f) => f.id === cand.formatId)!;
  const pillar = P.find((p) => p.id === cand.pillarId)!;

  // 3) Retrieve top-k facts (keyword; vector when embeddings exist) + 3 nearest samples
  const topFacts = allFacts
    .map((f) => ({ f, s: keywordOverlap(cand.topicText + " " + pillar.name, f.fact_text) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 12)
    .map((x) => x.f);
  const samples: string[] = (voice?.sample_posts as string[]) ?? [];
  const topicVec = lexicalEmbedding(cand.topicText);
  const nearestSamples = samples
    .map((s) => ({ s, sim: cosine(topicVec, lexicalEmbedding(s)) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, 3)
    .map((x) => x.s);

  const r = await generateJson<{ variants: { hook: string; body: string; hashtags: string[] }[] }>({
    system: DRAFT_SYSTEM,
    strong: true,
    temperature: 0.8,
    prompt: [
      `TOPIC: ${cand.topicText}`,
      `PILLAR: ${pillar.name}`,
      `FORMAT: ${format.label}. ${format.template_prompt}`,
      voiceBlock({
        style_summary: voice?.style_summary,
        audience: voice?.audience,
        do_words: voice?.do_words,
        dont_words: voice?.dont_words,
        emoji_policy: voice?.emoji_policy,
        cta_style: voice?.cta_style,
        tone: voice?.tone,
        samples: nearestSamples,
      }),
      profileBlock(liProfile),
      factsBlock(topFacts),
    ].join("\n\n"),
  });
  await recordLlm(supabase, profile.id, "draft");

  const emb = await embed(cand.topicText);
  if (emb) await recordLlm(supabase, profile.id, "embed");
  const group = randomUUID();
  const variants = (r.variants ?? []).slice(0, 2).map((v) => {
    const raw = `${v.hook ?? ""}\n${v.body ?? ""}`;
    const cited = extractFactTags(raw)
      .map((n) => topFacts[n - 1]?.id)
      .filter((x): x is string => Boolean(x));
    return { v, cited };
  });
  const rows = variants.map(({ v }) => ({
    user_id: profile.id,
    pillar_id: pillar.id,
    format_id: format.id,
    variant_group: group,
    topic_key: topicKey(cand.topicText),
    topic_text: cand.topicText,
    topic_embedding: emb ? toPgVector(emb) : null,
    hook: stripFactTags(String(v.hook ?? "")).trim(),
    body: stripFactTags(String(v.body ?? "")).trim(),
    hashtags: (v.hashtags ?? []).map((h) => String(h).replace(/^#/, "")).slice(0, 3),
    status: "drafted",
  }));
  const { data: inserted, error } = await supabase.from("drafts").insert(rows).select("id");
  if (error) throw new Error(error.message);

  // The prompt-local [F#] citations become stable fact ids for the checker
  for (const [i, d] of (inserted ?? []).entries()) {
    await runProfileCheck(supabase, profile.id, d.id);
    await runDraftFactCheck(supabase, profile.id, d.id, { citedFactIds: variants[i]?.cited ?? [] });
  }
  return { ok: true as const, draftIds: (inserted ?? []).map((d) => d.id), topic: cand.topicText };
}

