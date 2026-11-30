import { describe, expect, it } from "vitest";
import {
  checkCerts,
  checkDates,
  checkNumbers,
  checkRepos,
  extractDates,
  extractNumbers,
  runDeterministicChecks,
} from "@/lib/factcheck/deterministic";
import { gate } from "@/lib/factcheck/gate";
import {
  applyDeterministicOverride,
  classifySentence,
  extractFactTags,
  heuristicExtractClaims,
  heuristicVerify,
  stripFactTags,
} from "@/lib/factcheck/heuristic";
import type { FactRef } from "@/lib/factcheck/types";

describe("extractNumbers", () => {
  it("parses separators, suffixes, currency and percent", () => {
    const n = extractNumbers("We hit 1,200 users, 1.5k stars, $5M ARR, ₦2,000 fees and 40% growth, a 3x speedup.");
    expect(n.map((x) => [x.value, x.kind])).toEqual([
      [1200, "count"],
      [1500, "count"],
      [5_000_000, "money"],
      [2000, "money"],
      [40, "percent"],
      [3, "multiplier"],
    ]);
  });

  it("ignores years and labels like v2 / Q3", () => {
    expect(extractNumbers("In 2024 I shipped v2 in Q3.")).toEqual([]);
  });

  it("reads declared rounding qualifiers", () => {
    const q = extractNumbers("about 1,000 users, over 50 repos, under 10 bugs, 300+ stars").map((x) => x.qualifier);
    expect(q).toEqual(["approx", "atLeast", "atMost", "atLeast"]);
  });
});

describe("checkNumbers", () => {
  it("matches exact numbers across formats", () => {
    expect(checkNumbers("1.2k stars", "The repo has 1,200 stars")[0].status).toBe("match");
  });

  it("flags inflated numbers as mismatches", () => {
    expect(checkNumbers("grew revenue 90%", "revenue grew 30% year on year")[0].status).toBe("mismatch");
  });

  it("flags numbers absent from evidence as missing", () => {
    expect(checkNumbers("served 10,000 users", "Built a Next.js app")[0].status).toBe("missing");
  });

  it("allows declared rounding within 10%", () => {
    expect(checkNumbers("about 1,000 users", "1,080 signups")[0].status).toBe("match");
    expect(checkNumbers("about 1,000 users", "1,300 signups")[0].status).toBe("mismatch");
  });

  it("handles at-least / at-most claims", () => {
    expect(checkNumbers("over 1,000 users", "1,200 users")[0].status).toBe("match");
    expect(checkNumbers("over 1,000 users", "900 users")[0].status).toBe("mismatch");
    expect(checkNumbers("under 5% churn", "churn was 3%")[0].status).toBe("match");
  });
});

describe("dates", () => {
  it("extracts ISO, month-year and bare years", () => {
    expect(extractDates("Joined in March 2023, left 2025-06, founded 2019.").map((d) => [d.year, d.month])).toEqual([
      [2025, 6],
      [2023, 3],
      [2019, undefined],
    ]);
  });

  it("flags wrong years", () => {
    expect(checkDates("I joined Paystack in 2021", "Software Engineer, Paystack, 2022 – present")[0].status).toBe("mismatch");
    expect(checkDates("I joined in 2022", "Software Engineer, 2022 – present")[0].status).toBe("match");
  });

  it("flags wrong months when both sides have them", () => {
    expect(checkDates("graduated in July 2020", "Graduated: June 2020")[0].status).toBe("mismatch");
  });
});

describe("repos and certs", () => {
  it("requires mentioned repos to exist", () => {
    const r = checkRepos("I open-sourced sammy/ajo-circle and `postwise`", ["SammyCodes1/postwise"]);
    expect(r).toEqual([
      { repo: "sammy/ajo-circle", exists: false },
      { repo: "postwise", exists: true },
    ]);
  });

  it("does not treat fractions as repos", () => {
    expect(checkRepos("on call 24/7", [])).toEqual([]);
  });

  it("matches cert names against issued certs", () => {
    const certs = ["AWS Certified Solutions Architect – Associate", "Google Data Analytics Certificate"];
    expect(checkCerts("I'm now AWS Certified Solutions Architect Associate", certs).matched).toBe(certs[0]);
    expect(checkCerts("I'm a certified Kubernetes administrator", certs)).toEqual({ mentioned: true, matched: null });
    expect(checkCerts("I like shipping", certs).mentioned).toBe(false);
  });
});

describe("runDeterministicChecks", () => {
  it("contradiction beats everything", () => {
    const r = runDeterministicChecks("In 2021 I grew users 500%", "In 2022 users grew 50%");
    expect(r.verdict).toBe("contradicted");
    expect(r.notes.length).toBeGreaterThan(0);
  });

  it("is consistent when everything matches", () => {
    expect(runDeterministicChecks("In 2022 users grew 50%", "2022: users grew 50%").verdict).toBe("consistent");
  });

  it("reports no_checks for plain text", () => {
    expect(runDeterministicChecks("I enjoy teaching", "").verdict).toBe("no_checks");
  });
});

const facts: FactRef[] = [
  {
    id: "f1",
    fact_text: "Built postwise (repo SammyCodes1/postwise) in TypeScript, 120 stars",
    fact_type: "project",
    evidence_excerpt: "SammyCodes1/postwise · TypeScript · 120 stars",
    evidence_locator: "github:SammyCodes1/postwise",
    user_confirmed: true,
  },
  {
    id: "f2",
    fact_text: "Software Engineer at Paystack since 2022",
    fact_type: "role",
    evidence_excerpt: "Software Engineer, Paystack, 2022 – present",
    evidence_locator: "resume p.1",
    user_confirmed: true,
  },
];
const ctx = { repos: ["SammyCodes1/postwise"], certs: [] };

describe("heuristic pipeline", () => {
  it("classifies sentences", () => {
    expect(classifySentence("I think code review is underrated.")).toBe("opinion");
    expect(classifySentence("My repo hit 120 stars.")).toBe("metric");
    expect(classifySentence("I joined Paystack in 2022.")).toBe("date");
    expect(classifySentence("I built a scheduling engine.")).toBe("fact");
    expect(classifySentence("Consistency compounds.")).toBe("general");
  });

  it("supports a claim backed by a source", () => {
    const c = heuristicVerify({ claim_text: "postwise has 120 stars on GitHub.", claim_type: "metric" }, facts, ctx);
    expect(c.verdict).toBe("supported");
    expect(c.source_fact_ids).toContain("f1");
  });

  it("blocks a fake metric (the plan's week-4 acceptance test)", () => {
    const c = heuristicVerify({ claim_text: "postwise has 12,000 stars on GitHub.", claim_type: "metric" }, facts, ctx);
    expect(c.verdict).toBe("contradicted");
    expect(gate([c]).factcheck_status).toBe("fail");
  });

  it("marks unbacked achievements as unsupported", () => {
    const c = heuristicVerify({ claim_text: "I won a national hackathon.", claim_type: "fact" }, facts, ctx);
    expect(c.verdict).toBe("unsupported");
  });

  it("lets opinions pass but still checks named repos", () => {
    expect(heuristicVerify({ claim_text: "Ship small, ship often.", claim_type: "general" }, facts, ctx).verdict).toBe("opinion");
    expect(heuristicVerify({ claim_text: "Check out `ghost-repo`.", claim_type: "general" }, facts, ctx).verdict).toBe("contradicted");
  });

  it("extracts claims and strips fact tags", () => {
    const text = "I joined Paystack in 2022 [F2]. I think mentoring matters.\n#career #growth";
    expect(extractFactTags(text)).toEqual([2]);
    expect(stripFactTags(text)).not.toContain("[F2]");
    const claims = heuristicExtractClaims(text);
    expect(claims.map((c) => c.claim_type)).toEqual(["date", "opinion"]);
  });
});

describe("deterministic override of LLM verdicts", () => {
  it("downgrades an LLM 'supported' when numbers don't match", () => {
    const out = applyDeterministicOverride(
      { claim_text: "Grew to 5,000 users", claim_type: "metric", verdict: "supported", source_fact_ids: ["x"], explanation: "", evidence_excerpt: null },
      "Grew to 500 users",
      ctx,
    );
    expect(out.verdict).toBe("contradicted");
  });

  it("never upgrades a verdict", () => {
    const out = applyDeterministicOverride(
      { claim_text: "Grew to 500 users", claim_type: "metric", verdict: "unsupported", source_fact_ids: [], explanation: "", evidence_excerpt: null },
      "Grew to 500 users",
      ctx,
    );
    expect(out.verdict).toBe("unsupported");
  });
});

describe("gate", () => {
  it("passes opinions and supported claims", () => {
    expect(gate([{ verdict: "supported" }, { verdict: "opinion" }])).toMatchObject({ factcheck_status: "pass", status: "ready" });
  });
  it("needs proof for unsupported", () => {
    expect(gate([{ verdict: "supported" }, { verdict: "unsupported" }])).toMatchObject({ factcheck_status: "warn", status: "needs_proof" });
  });
  it("blocks contradicted", () => {
    expect(gate([{ verdict: "unsupported" }, { verdict: "contradicted" }])).toMatchObject({ factcheck_status: "fail" });
  });
});
