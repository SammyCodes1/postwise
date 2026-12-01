export type ClaimType = "fact" | "metric" | "date" | "opinion" | "general";
export type Verdict = "supported" | "unsupported" | "contradicted" | "opinion";

export type FactRef = {
  id: string;
  fact_text: string;
  fact_type: string;
  evidence_excerpt: string | null;
  evidence_locator: string | null;
  user_confirmed: boolean;
  origin?: "user" | "research";
  source_url?: string | null;
};

export type CheckedClaim = {
  claim_text: string;
  claim_type: ClaimType;
  verdict: Verdict;
  source_fact_ids: string[];
  explanation: string;
  evidence_excerpt: string | null;
};
