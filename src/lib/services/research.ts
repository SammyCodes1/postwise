import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { configured, NotConfiguredError } from "../env";
import { embed, generateJson, researchTopic } from "../ai/openai";
import { TOPIC_DRAFT_SYSTEM, factsBlock, voiceBlock } from "../ai/prompts";
import { lexicalEmbedding, cosine, toPgVector } from "../embeddings";
import { extractFactTags, stripFactTags } from "../factcheck/heuristic";
import { profileBlock } from "../profile";
import { validateTopic } from "../research";
import { topicKey } from "../text";
import { planTopicDraft, selectFactsForTopic } from "../topic";
import type { Format, Pillar, Profile } from "../types";
import { assertWithinLimit, recordLlm } from "../usage";
import { createAdminClient } from "../supabase/admin";
import { loadRotationLog } from "./drafts";
import { runDraftFactCheck } from "./factcheck";
import { getLinkedInProfile, runProfileCheck } from "./profile";

type FactRow = { id: string; fact_text: string; fact_type: string; origin?: string | null; source_url?: string | null };

/**
 * "Draft from a topic": research the exact topic on the web (OpenAI Responses
 * API + web_search), store findings with URLs as research facts, then write
 * variants about that topic only. Gates (profile check, fact-check, approval)
 * are unchanged.
 */
export async function generateTopicDraft(supabase: SupabaseClient, profile: Profile, rawTopic: string) {
  const v = validateTopic(rawTopic);
  if (!v.ok) throw new Error(v.reason);
  const topic = v.topic;
  if (!configured.ai()) throw new NotConfiguredError("Topic research (OPENAI_API_KEY)");
  if (!configured.serviceRole()) throw new NotConfiguredError("Topic research (SUPABASE_SERVICE_ROLE_KEY)");
  await assertWithinLimit(supabase, profile, "research");

  // 1) Research (counts against the weekly research + AI budget even if nothing is found)
  const research = await researchTopic(topic);
  await recordLlm(supabase, profile.id, "research");
  if (research.findings.length === 0) {
    throw new Error(
      research.searched
        ? "The web search didn't return findings we could cite for that topic. Try wording it more specifically."
        : "The research model didn't search the web, so there's nothing to cite. Try again or set OPENAI_RESEARCH_MODEL to a model that supports web_search.",
    );
  }

  // 2) Store findings (server-only writes: users can't forge research facts)
  const admin = createAdminClient();
  const { data: src, error: srcErr } = await admin
    .from("sources")
    .insert({
      user_id: profile.id,
      type: "research",
      title: `Research: ${topic}`.slice(0, 300),
      raw_text: research.queries.length ? `Searched: ${research.queries.join(" | ")}` : null,
      fetched_at: new Date().toISOString(),
      verified_by_user: false,
    })
    .select("id")
    .single();
  if (srcErr || !src) throw new Error(srcErr?.message ?? "Could not save research");
  const factRows = [];
  for (const f of research.findings) {
    const vec = await embed(f.fact_text);
    if (vec) await recordLlm(supabase, profile.id, "embed");
    factRows.push({
      user_id: profile.id,
      source_id: src.id,
      fact_text: f.fact_text,
      fact_type: "finding",
      origin: "research",
      source_url: f.url,
      source_title: f.title?.slice(0, 300) ?? null,
      topic,
      evidence_excerpt: f.excerpt,
      evidence_locator: f.url,
      embedding: vec ? toPgVector(vec) : null,
      confidence: 0.6,
      user_confirmed: false,
    });
  }
  const { data: savedFacts, error: fErr } = await admin.from("source_facts").insert(factRows).select("id, fact_text, fact_type, origin, source_url");
  if (fErr) throw new Error(fErr.message);

  // 3) Plan + draft about this topic only
  const [{ data: pillars }, { data: formats }, { data: ownFacts }, { data: voice }, liProfile, log] = await Promise.all([
    supabase.from("pillars").select("*").eq("user_id", profile.id).eq("active", true),
    supabase.from("formats").select("*").eq("requires_media", false),
    supabase.from("source_facts").select("id, fact_text, fact_type, origin, source_url").eq("user_id", profile.id).eq("origin", "user").limit(200),
    supabase.from("voice_profiles").select("*").eq("user_id", profile.id).maybeSingle(),
    getLinkedInProfile(supabase, profile.id),
    loadRotationLog(supabase, profile.id),
  ]);
  const P = (pillars ?? []) as Pillar[];
  const F = (formats ?? []) as Format[];
  const plan = planTopicDraft(topic, P, F, log);
  const format = F.find((f) => f.id === plan.formatId);
  const pillar = P.find((p) => p.id === plan.pillarId);
  const facts = selectFactsForTopic<FactRow>(topic, (savedFacts ?? []) as FactRow[], (ownFacts ?? []) as FactRow[]);
  const samples: string[] = (voice?.sample_posts as string[]) ?? [];
  const tv = lexicalEmbedding(topic);
  const nearestSamples = samples
    .map((s) => ({ s, sim: cosine(tv, lexicalEmbedding(s)) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, 3)
    .map((x) => x.s);

  const r = await generateJson<{ variants: { hook: string; body: string; hashtags: string[] }[] }>({
    system: TOPIC_DRAFT_SYSTEM,
    strong: true,
    prompt: [
      `TOPIC (write only about this): ${topic}`,
      pillar ? `PILLAR: ${pillar.name}` : "",
      format ? `FORMAT: ${format.label}. ${format.template_prompt}` : "",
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
      factsBlock(facts),
    ]
      .filter(Boolean)
      .join("\n\n"),
  });
  await recordLlm(supabase, profile.id, "draft");

  const emb = await embed(topic);
  const group = randomUUID();
  const variants = (r.variants ?? []).slice(0, 2).map((x) => ({
    x,
    cited: extractFactTags(`${x.hook ?? ""}\n${x.body ?? ""}`)
      .map((n) => facts[n - 1]?.id)
      .filter((id): id is string => Boolean(id)),
  }));
  if (variants.length === 0) throw new Error("The AI didn't return a draft. Try again.");
  const { data: inserted, error } = await supabase
    .from("drafts")
    .insert(
      variants.map(({ x }) => ({
        user_id: profile.id,
        pillar_id: pillar?.id ?? null,
        format_id: format?.id ?? null,
        variant_group: group,
        topic_key: topicKey(topic),
        topic_text: topic,
        topic_embedding: emb ? toPgVector(emb) : null,
        research_source_id: src.id,
        hook: stripFactTags(String(x.hook ?? "")).trim(),
        body: stripFactTags(String(x.body ?? "")).trim(),
        hashtags: (x.hashtags ?? []).map((h) => String(h).replace(/^#/, "")).slice(0, 3),
        status: "drafted",
      })),
    )
    .select("id");
  if (error) throw new Error(error.message);

  // Same gates as every draft: profile check first, then fact-check (cited ids become stable fact ids)
  for (const [i, d] of (inserted ?? []).entries()) {
    await runProfileCheck(supabase, profile.id, d.id);
    await runDraftFactCheck(supabase, profile.id, d.id, { citedFactIds: variants[i]?.cited ?? [] });
  }
  return {
    draftIds: (inserted ?? []).map((d) => d.id),
    topic,
    findings: research.findings.length,
    warnings: plan.topicWarnings.map((w) => w.detail),
  };
}
