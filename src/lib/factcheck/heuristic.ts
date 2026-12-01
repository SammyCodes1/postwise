import { keywordOverlap, splitSentences } from "../text";
import { extractDates, extractNumbers, runDeterministicChecks } from "./deterministic";
import type { CheckedClaim, ClaimType, FactRef } from "./types";

// Offline claim extraction + verification used when no LLM is configured, and
// as a deterministic safety net on top of LLM verdicts.

const OPINION = /\b(i think|i believe|in my (opinion|view|experience)|i feel|imo|should|shouldn't|must|never|always|best|worst|overrated|underrated|love|hate|favorite|favourite|unpopular opinion|hot take)\b|\?\s*$/i;
const ACHIEVEMENT =
  /\b(i|we|my team)\b.*\b(built|launched|shipped|led|founded|co-founded|earned|won|joined|worked|managed|grew|increased|reduced|cut|raised|hired|graduated|published|released|created|designed|migrated|scaled|completed|passed|became|got|hit|reached|delivered|deployed|mentored|trained|spoke)\b/i;

export function classifySentence(s: string): ClaimType {
  const hasNum = extractNumbers(s).length > 0;
  const hasDate = extractDates(s).length > 0;
  if (OPINION.test(s) && !hasNum && !hasDate) return "opinion";
  if (hasNum) return "metric";
  if (hasDate) return "date";
  if (ACHIEVEMENT.test(s) || /\b(certified|certification|repo|repository)\b/i.test(s)) return "fact";
  if (OPINION.test(s)) return "opinion";
  return "general";
}

export function heuristicExtractClaims(text: string): { claim_text: string; claim_type: ClaimType }[] {
  return splitSentences(stripFactTags(text))
    .filter((s) => s.length > 3 && !/^#\w+(\s+#\w+)*$/.test(s))
    .map((s) => ({ claim_text: s, claim_type: classifySentence(s) }));
}

export function stripFactTags(text: string): string {
  return text.replace(/\s?\[F\d+(?:\s*,\s*F?\d+)*\]/g, "");
}

export function extractFactTags(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(/\[F(\d+(?:\s*,\s*F?\d+)*)\]/g)) {
    for (const part of m[1].split(",")) out.add(Number(part.replace(/\D/g, "")));
  }
  return [...out];
}

export function retrieveByKeywords(claim: string, facts: FactRef[], k = 3): FactRef[] {
  return facts
    .map((f) => ({ f, s: keywordOverlap(claim, `${f.fact_text} ${f.evidence_excerpt ?? ""}`) }))
    .filter((x) => x.s >= 0.25)
    .sort((a, b) => b.s - a.s)
    .slice(0, k)
    .map((x) => x.f);
}

export function factEvidence(f: FactRef): string {
  const web = f.origin === "research" ? ` (web research${f.source_url ? `: ${f.source_url}` : ""})` : "";
  return `${f.fact_text}${web}\n${f.evidence_excerpt ?? ""}`;
}

const FIRST_PERSON = /\b(i|i'm|i've|i'd|i'll|me|my|mine|we|we're|we've|our|ours|us)\b/i;

/** True when a sentence makes a claim about the author (first person). */
export function isAboutAuthor(text: string): boolean {
  return FIRST_PERSON.test(text.replace(/[’]/g, "'").replace(/\bI\/O\b/gi, "io"));
}

/**
 * Web research can back claims about the world, never claims about the author.
 * If a first-person claim is "supported" only by research findings, downgrade it.
 */
export function applyResearchScope(claim: CheckedClaim, facts: FactRef[]): CheckedClaim {
  if (claim.verdict !== "supported" || !isAboutAuthor(claim.claim_text)) return claim;
  const used = facts.filter((f) => claim.source_fact_ids.includes(f.id));
  if (used.length > 0 && used.some((f) => f.origin !== "research")) return claim;
  return {
    ...claim,
    verdict: "unsupported",
    source_fact_ids: [],
    explanation: "Web research can't prove things about you. Add your own source, or rephrase it as an opinion.",
    evidence_excerpt: null,
  };
}

export function heuristicVerify(
  claim: { claim_text: string; claim_type: ClaimType },
  facts: FactRef[],
  ctx: { repos: string[]; certs: string[] },
): CheckedClaim {
  if (claim.claim_type === "opinion" || claim.claim_type === "general") {
    const det = runDeterministicChecks(claim.claim_text, "", ctx);
    // A "general" sentence that names a repo or a cert still has to check out
    if (det.repos.some((r) => !r.exists) || (det.cert.mentioned && !det.cert.matched)) {
      return {
        ...claim,
        claim_type: "fact",
        verdict: det.repos.some((r) => !r.exists) ? "contradicted" : "unsupported",
        source_fact_ids: [],
        explanation: det.notes.join(" "),
        evidence_excerpt: null,
      };
    }
    return { ...claim, verdict: "opinion", source_fact_ids: [], explanation: "Opinion or general statement: passes.", evidence_excerpt: null };
  }
  const candidates = retrieveByKeywords(claim.claim_text, facts);
  const evidence = candidates.map(factEvidence).join("\n");
  const det = runDeterministicChecks(claim.claim_text, evidence, ctx);
  if (det.verdict === "contradicted") {
    return {
      ...claim,
      verdict: "contradicted",
      source_fact_ids: candidates.map((c) => c.id),
      explanation: det.notes.join(" "),
      evidence_excerpt: candidates[0]?.evidence_excerpt ?? candidates[0]?.fact_text ?? null,
    };
  }
  if (candidates.length === 0 || det.verdict === "unsupported") {
    return {
      ...claim,
      verdict: "unsupported",
      source_fact_ids: [],
      explanation: det.notes.length ? det.notes.join(" ") : "No source backs this up yet. Add proof, rephrase as an opinion, or remove it.",
      evidence_excerpt: null,
    };
  }
  const best = candidates[0];
  const strong = keywordOverlap(claim.claim_text, factEvidence(best)) >= 0.4 || det.verdict === "consistent";
  return {
    ...claim,
    verdict: strong ? "supported" : "unsupported",
    source_fact_ids: strong ? candidates.map((c) => c.id) : [],
    explanation: strong ? `Matches your source: "${best.fact_text}"` : "Only a weak match in your sources. Add proof or rephrase.",
    evidence_excerpt: strong ? (best.evidence_excerpt ?? best.fact_text) : null,
  };
}

/** Combine an LLM verdict with the deterministic rules: rules can only make it stricter. */
export function applyDeterministicOverride(
  llm: CheckedClaim,
  evidenceText: string,
  ctx: { repos: string[]; certs: string[] },
): CheckedClaim {
  if (llm.claim_type === "opinion" || llm.claim_type === "general") {
    const det = runDeterministicChecks(llm.claim_text, "", ctx);
    if (det.repos.some((r) => !r.exists)) {
      return { ...llm, verdict: "contradicted", explanation: [llm.explanation, ...det.notes].filter(Boolean).join(" ") };
    }
    return llm;
  }
  const det = runDeterministicChecks(llm.claim_text, evidenceText, ctx);
  if (det.verdict === "contradicted") {
    return { ...llm, verdict: "contradicted", explanation: [llm.explanation, ...det.notes].filter(Boolean).join(" ") };
  }
  if (det.verdict === "unsupported" && llm.verdict === "supported") {
    return { ...llm, verdict: "unsupported", explanation: [llm.explanation, ...det.notes].filter(Boolean).join(" ") };
  }
  return llm;
}
