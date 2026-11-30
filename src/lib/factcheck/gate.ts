import type { CheckedClaim } from "./types";

// Gate (plan §5.4 step 4)
//  - any contradicted claim -> blocked until fixed      (factcheck 'fail', status 'needs_proof')
//  - any unsupported claim  -> needs proof              (factcheck 'warn', status 'needs_proof')
//  - opinions and general statements pass               (factcheck 'pass', status 'ready')

export type GateResult = {
  factcheck_status: "pass" | "warn" | "fail";
  status: "ready" | "needs_proof";
  counts: { supported: number; unsupported: number; contradicted: number; opinion: number };
};

export function gate(claims: Pick<CheckedClaim, "verdict">[]): GateResult {
  const counts = { supported: 0, unsupported: 0, contradicted: 0, opinion: 0 };
  for (const c of claims) counts[c.verdict]++;
  if (counts.contradicted > 0) return { factcheck_status: "fail", status: "needs_proof", counts };
  if (counts.unsupported > 0) return { factcheck_status: "warn", status: "needs_proof", counts };
  return { factcheck_status: "pass", status: "ready", counts };
}

export function verdictColor(v: CheckedClaim["verdict"]): "green" | "amber" | "red" | "gray" {
  return v === "supported" ? "green" : v === "unsupported" ? "amber" : v === "contradicted" ? "red" : "gray";
}
