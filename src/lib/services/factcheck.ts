import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { configured } from "../env";
import { generateJson } from "../ai/openai";
import { CLAIMS_SYSTEM, VERIFY_SYSTEM } from "../ai/prompts";
import { createAdminClient } from "../supabase/admin";
import { gate } from "../factcheck/gate";
import {
  applyDeterministicOverride,
  applyResearchScope,
  extractFactTags,
  factEvidence,
  heuristicExtractClaims,
  heuristicVerify,
  retrieveByKeywords,
  stripFactTags,
} from "../factcheck/heuristic";
import type { CheckedClaim, ClaimType, FactRef } from "../factcheck/types";
import { recordLlm } from "../usage";
import { findBannedWords } from "../voice";
import { keywordOverlap } from "../text";

export async function loadFactContext(supabase: SupabaseClient, userId: string) {
  const [{ data: facts }, { data: sources }] = await Promise.all([
    supabase.from("source_facts").select("id, fact_text, fact_type, evidence_excerpt, evidence_locator, user_confirmed, source_id, origin, source_url").eq("user_id", userId),
    supabase.from("sources").select("id, type, title, uri").eq("user_id", userId),
  ]);
  const factRows = (facts ?? []) as (FactRef & { source_id: string })[];
  const repoFromSources = (sources ?? [])
    .filter((s) => s.type === "github" && typeof s.uri === "string")
    .map((s) => String(s.uri).replace(/^https:\/\/github\.com\//, ""));
  const repoFromFacts = factRows
    .filter((f) => f.evidence_locator?.startsWith("github:"))
    .map((f) => (f.evidence_locator ?? "").replace(/^github:/, "").split("#")[0]);
  const repos = [...repoFromSources, ...repoFromFacts].filter((r) => r.includes("/"));
  const certs = factRows.filter((f) => f.fact_type === "cert").map((f) => f.fact_text);
  return { facts: factRows, ctx: { repos: Array.from(new Set(repos)), certs } };
}

/** Extract + verify claims for a text against the user's facts (no DB writes). */
export async function checkText(
  supabase: SupabaseClient,
  userId: string,
  text: string,
  opts: { useLlm?: boolean; citedFactIds?: string[] } = {},
): Promise<CheckedClaim[]> {
  const { facts, ctx } = await loadFactContext(supabase, userId);
  const useLlm = (opts.useLlm ?? true) && configured.ai();
  const tagged = extractFactTags(text);
  const clean = stripFactTags(text);

  let claims: { claim_text: string; claim_type: ClaimType }[];
  if (useLlm) {
    try {
      const r = await generateJson<{ claims: { claim_text: string; claim_type: ClaimType }[] }>({ system: CLAIMS_SYSTEM, prompt: clean });
      claims = (r.claims ?? []).filter((c) => c.claim_text && c.claim_type);
      await recordLlm(supabase, userId, "factcheck");
    } catch {
      claims = heuristicExtractClaims(clean);
    }
  } else {
    claims = heuristicExtractClaims(clean);
  }

  const out: CheckedClaim[] = [];
  for (const c of claims) {
    if (!useLlm || c.claim_type === "opinion" || c.claim_type === "general") {
      out.push(heuristicVerify(c, facts, ctx));
      continue;
    }
    // Retrieval: keyword matches + facts the draft explicitly cited
    const cited = [
      ...tagged.map((n) => facts[n - 1]).filter(Boolean),
      ...facts.filter((f) => opts.citedFactIds?.includes(f.id)),
    ].filter((f) => keywordOverlap(c.claim_text, factEvidence(f)) > 0 || opts.citedFactIds?.includes(f.id));
    const candidates = Array.from(new Map([...retrieveByKeywords(c.claim_text, facts, 5), ...cited].map((f) => [f.id, f])).values());
    if (candidates.length === 0) {
      out.push(heuristicVerify(c, facts, ctx));
      continue;
    }
    const evidence = candidates.map((f, i) => `[${f.id}] (E${i + 1}) ${factEvidence(f)}`).join("\n");
    try {
      const v = await generateJson<{ verdict: CheckedClaim["verdict"]; fact_ids: string[]; explanation: string }>({
        system: VERIFY_SYSTEM,
        prompt: `CLAIM: ${c.claim_text}\n\nEVIDENCE:\n${evidence}`,
        temperature: 0,
      });
      await recordLlm(supabase, userId, "factcheck");
      const ids = (v.fact_ids ?? []).filter((id) => candidates.some((f) => f.id === id));
      const first = candidates.find((f) => f.id === ids[0]);
      const llm: CheckedClaim = {
        ...c,
        verdict: ["supported", "unsupported", "contradicted"].includes(v.verdict) ? v.verdict : "unsupported",
        source_fact_ids: ids,
        explanation: v.explanation ?? "",
        evidence_excerpt: first ? (first.evidence_excerpt ?? first.fact_text) : null,
      };
      out.push(applyDeterministicOverride(llm, candidates.map(factEvidence).join("\n"), ctx));
    } catch {
      out.push(heuristicVerify(c, facts, ctx));
    }
  }
  return out.map((c) => applyResearchScope(c, facts));
}

/** Run the full fact-check for a draft and persist claims + gate (server-only writes). */
export async function runDraftFactCheck(
  supabase: SupabaseClient,
  userId: string,
  draftId: string,
  opts: { citedFactIds?: string[] } = {},
) {
  const { data: draft, error } = await supabase.from("drafts").select("id, user_id, hook, body, status").eq("id", draftId).single();
  if (error || !draft) throw new Error("Draft not found");
  if (draft.status === "published") throw new Error("Published drafts are final");

  const claims = await checkText(supabase, userId, `${draft.hook}\n\n${draft.body}`, { citedFactIds: opts.citedFactIds });
  const { data: voice } = await supabase.from("voice_profiles").select("dont_words").eq("user_id", userId).maybeSingle();
  const banned = findBannedWords(`${draft.hook} ${draft.body}`, (voice?.dont_words as string[]) ?? []);
  if (banned.length) {
    claims.push({
      claim_text: `Uses words on your never-use list: ${banned.join(", ")}`,
      claim_type: "general",
      verdict: "unsupported",
      source_fact_ids: [],
      explanation: "Edit these words out to continue.",
      evidence_excerpt: null,
    });
  }
  const g = gate(claims);

  const admin = createAdminClient();
  await admin.from("claims").delete().eq("draft_id", draftId).eq("user_id", userId);
  if (claims.length) {
    const { error: insErr } = await admin.from("claims").insert(claims.map((c) => ({ ...c, user_id: userId, draft_id: draftId })));
    if (insErr) throw new Error(insErr.message);
  }
  const { error: updErr } = await admin
    .from("drafts")
    .update({ factcheck_status: g.factcheck_status, status: g.status })
    .eq("id", draftId)
    .eq("user_id", userId)
    .in("status", ["drafted", "ready", "needs_proof", "idea", "failed"]);
  if (updErr) throw new Error(updErr.message);
  return g;
}
