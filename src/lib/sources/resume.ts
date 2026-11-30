import type { FactDraft } from "./github";

// Heuristic resume fact extraction (fallback when no LLM is configured).
const ROLE = /\b(engineer|developer|designer|manager|lead|founder|co-founder|intern|analyst|consultant|director|head of|architect|scientist|officer|specialist|administrator|teacher|lecturer)\b/i;
const YEAR = /\b(19|20)\d{2}\b/;
const METRIC = /\d+(?:[.,]\d+)?\s?(%|k\b|m\b|x\b|users|customers|clients|downloads|stars|hours|days|people|engineers)/i;

export function heuristicResumeFacts(pages: string[]): FactDraft[] {
  const out: FactDraft[] = [];
  pages.forEach((page, i) => {
    const lines = page
      .split(/\n|•|·|▪/)
      .map((l) => l.replace(/\s+/g, " ").trim())
      .filter((l) => l.length >= 12 && l.length <= 240);
    for (const l of lines) {
      let type: FactDraft["fact_type"] | null = null;
      if (METRIC.test(l)) type = "metric";
      else if (ROLE.test(l) && YEAR.test(l)) type = "role";
      else if (/\b(certified|certification|certificate)\b/i.test(l)) type = "cert";
      if (type) out.push({ fact_text: l, fact_type: type, evidence_excerpt: l, evidence_locator: `page ${i + 1}`, confidence: 0.5 });
    }
  });
  return out.slice(0, 60);
}
