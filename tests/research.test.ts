import { afterEach, describe, expect, it, vi } from "vitest";
import { factsBlock } from "@/lib/ai/prompts";
import { applyResearchScope, factEvidence, isAboutAuthor } from "@/lib/factcheck/heuristic";
import type { CheckedClaim, FactRef } from "@/lib/factcheck/types";
import { checkLimit } from "@/lib/plans";
import { collectSources, normalizeUrl, outputText, parseResearch, researchPrompt, validateTopic, type ResponsesPayload } from "@/lib/research";
import type { RotationEntry } from "@/lib/rotation";
import { SAMPLE_RESEARCH, sampleDraft } from "@/lib/sample";
import { planTopicDraft, selectFactsForTopic } from "@/lib/topic";

const PG = "https://www.postgresql.org/about/news/postgresql-18-released-3142/";

function payload(text: string, opts: { annotations?: { url: string; title?: string; start: number; end: number }[]; sources?: string[]; searched?: boolean } = {}): ResponsesPayload {
  const out: NonNullable<ResponsesPayload["output"]> = [];
  if (opts.searched !== false) out.push({ type: "web_search_call", action: { type: "search", query: "postgresql 18 async io", sources: (opts.sources ?? []).map((url) => ({ type: "url", url })) } });
  out.push({
    type: "message",
    content: [{ type: "output_text", text, annotations: (opts.annotations ?? []).map((a) => ({ type: "url_citation", url: a.url, title: a.title, start_index: a.start, end_index: a.end })) }],
  });
  return { output: out };
}

describe("research parsing", () => {
  it("normalizes URLs for comparison (tracking params, www, trailing slash, hash)", () => {
    expect(normalizeUrl("https://WWW.Example.com/a/?utm_source=x&id=2#top")).toBe("https://example.com/a?id=2");
    expect(normalizeUrl("https://example.com/")).toBe("https://example.com/");
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("not a url")).toBeNull();
  });

  it("collects cited and searched sources and reads the output text", () => {
    const p = payload("hello", { annotations: [{ url: PG, title: "PostgreSQL 18 Released!", start: 0, end: 5 }], sources: ["https://example.com/other?utm_medium=a"] });
    expect(collectSources(p).map((s) => s.url)).toEqual(["https://example.com/other?utm_medium=a", PG]);
    expect(outputText(p)).toBe("hello");
  });

  it("keeps JSON findings whose URL came from the search and drops invented URLs", () => {
    const json = JSON.stringify({
      findings: [
        { fact: "PostgreSQL 18 introduces an asynchronous I/O subsystem ([postgresql.org](https://www.postgresql.org/x)).", url: `${PG}?utm_source=openai`, quote: "AIO lets PostgreSQL issue multiple I/O requests concurrently" },
        { fact: "The new I/O subsystem showed up to 3x faster reads from storage.", url: PG, quote: "up to 3× performance improvements" },
        { fact: "PostgreSQL 18 makes every query 10x faster on all hardware.", url: "https://made-up.example/blog", quote: "" },
        { fact: "PostgreSQL 18 introduces an asynchronous I/O subsystem.", url: PG },
      ],
    });
    const r = parseResearch(payload("```json\n" + json + "\n```", { sources: [PG] }));
    expect(r.searched).toBe(true);
    expect(r.queries).toEqual(["postgresql 18 async io"]);
    expect(r.findings).toHaveLength(2);
    expect(r.findings[0]).toMatchObject({ fact_text: "PostgreSQL 18 introduces an asynchronous I/O subsystem.", url: PG });
    expect(r.findings.some((f) => f.url.includes("made-up"))).toBe(false);
  });

  it("falls back to the sentences covered by url_citation annotations", () => {
    const text = "Intro line.\nPostgreSQL 18 adds a uuidv7() function for better UUID indexing. Another unrelated sentence.";
    const start = text.indexOf(" Another");
    const r = parseResearch(payload(text, { annotations: [{ url: PG, title: "PostgreSQL 18 Released!", start, end: start }] }));
    expect(r.findings).toEqual([{ fact_text: "PostgreSQL 18 adds a uuidv7() function for better UUID indexing.", url: PG, title: "PostgreSQL 18 Released!", excerpt: null }]);
  });

  it("returns no findings when the model didn't search (never invents facts)", () => {
    const r = parseResearch(payload(JSON.stringify({ findings: [{ fact: "Something plausible but unsourced here.", url: PG }] }), { searched: false }));
    expect(r).toMatchObject({ searched: false, findings: [] });
  });

  it("caps the number of findings", () => {
    const findings = Array.from({ length: 10 }, (_, i) => ({ fact: `Finding number ${i} about the topic in detail.`, url: PG }));
    expect(parseResearch(payload(JSON.stringify({ findings }), { sources: [PG] }), 4).findings).toHaveLength(4);
  });

  it("validates topics and builds a strict prompt", () => {
    expect(validateTopic("  Postgres   18 async IO ")).toEqual({ ok: true, topic: "Postgres 18 async IO" });
    expect(validateTopic("ai").ok).toBe(false);
    expect(validateTopic("x".repeat(201)).ok).toBe(false);
    expect(validateTopic("read https://example.com").ok).toBe(false);
    const p = researchPrompt("Postgres 18 async IO");
    expect(p).toContain('"Postgres 18 async IO"');
    expect(p).toMatch(/JSON/);
    expect(p).toMatch(/Stay strictly on this topic/);
  });
});

describe("OpenAI web research call", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it("uses the Responses API with a required web_search tool and source includes", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("OPENAI_RESEARCH_MODEL", "");
    const resp = payload(JSON.stringify({ findings: [{ fact: "PostgreSQL 18 adds a uuidv7() function.", url: PG }] }), { sources: [PG] });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(resp), { status: 200 }));
    const { researchTopic } = await import("@/lib/ai/openai");
    const r = await researchTopic("Postgres 18 uuidv7", fetchMock as unknown as typeof fetch);
    expect(r.findings).toHaveLength(1);
    expect(r.model).toBe("gpt-6-luna");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ model: "gpt-6-luna", tool_choice: "required", include: ["web_search_call.action.sources"], reasoning: { effort: "low" } });
    expect(body.tools[0].type).toBe("web_search");
  });
  it("honours OPENAI_RESEARCH_MODEL and surfaces HTTP errors", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("OPENAI_RESEARCH_MODEL", "gpt-5.4-mini");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 429 }));
    const { researchTopic } = await import("@/lib/ai/openai");
    await expect(researchTopic("topic here", fetchMock as unknown as typeof fetch)).rejects.toThrow(/429/);
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)).model).toBe("gpt-5.4-mini");
  });
  it("without a key: refuses to research and makes no network call", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const fetchMock = vi.fn();
    const { researchTopic } = await import("@/lib/ai/openai");
    await expect(researchTopic("topic here", fetchMock as unknown as typeof fetch)).rejects.toThrow(/not configured/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("research facts in the fact-check", () => {
  const web: FactRef = { id: "w1", fact_text: "PostgreSQL 18 shipped async I/O.", fact_type: "finding", evidence_excerpt: null, evidence_locator: PG, user_confirmed: false, origin: "research", source_url: PG };
  const own: FactRef = { id: "u1", fact_text: "I upgraded our API database to PostgreSQL 18.", fact_type: "project", evidence_excerpt: null, evidence_locator: null, user_confirmed: true, origin: "user" };
  const supported = (text: string, ids: string[]): CheckedClaim => ({ claim_text: text, claim_type: "fact", verdict: "supported", source_fact_ids: ids, explanation: "", evidence_excerpt: "x" });

  it("detects first-person claims", () => {
    expect(isAboutAuthor("I upgraded to Postgres 18")).toBe(true);
    expect(isAboutAuthor("Our team cut latency")).toBe(true);
    expect(isAboutAuthor("PostgreSQL 18 shipped async I/O")).toBe(false);
  });
  it("web research can't prove things about the author", () => {
    const r = applyResearchScope(supported("I shipped async I/O in PostgreSQL 18.", ["w1"]), [web, own]);
    expect(r).toMatchObject({ verdict: "unsupported", source_fact_ids: [] });
    expect(r.explanation).toMatch(/can't prove things about you/);
  });
  it("research still supports claims about the world, and own facts support claims about the author", () => {
    expect(applyResearchScope(supported("PostgreSQL 18 shipped async I/O.", ["w1"]), [web]).verdict).toBe("supported");
    expect(applyResearchScope(supported("I upgraded our database to PostgreSQL 18.", ["u1", "w1"]), [web, own]).verdict).toBe("supported");
  });
  it("marks web evidence and web facts in prompts", () => {
    expect(factEvidence(web)).toContain(`(web research: ${PG})`);
    expect(factEvidence(own)).not.toContain("web research");
    expect(factsBlock([{ fact_text: "A", origin: "research" }, { fact_text: "B" }])).toBe("FACTS:\n[F1] (web) A\n[F2] B");
  });
});

describe("topic draft planning", () => {
  const pillars = [
    { id: "p1", name: "Backend engineering", description: "Postgres, queues, APIs" },
    { id: "p2", name: "Career", description: "Lessons from my career" },
  ];
  const formats = [
    { id: "f1", key: "story" },
    { id: "f2", key: "how-to" },
    { id: "f3", key: "carousel", requires_media: true },
  ];
  const now = new Date("2026-12-01T12:00:00Z");
  const at = (d: number) => new Date(now.getTime() - d * 86_400_000);
  it("picks the matching pillar and a format that isn't overused; never a media format", () => {
    const log: RotationEntry[] = [
      { pillarId: "p1", formatId: "f1", topicKey: "a", topicText: "queues", topicEmbedding: null, publishedAt: at(1) },
      { pillarId: "p2", formatId: "f1", topicKey: "b", topicText: "career", topicEmbedding: null, publishedAt: at(2) },
    ];
    const plan = planTopicDraft("Postgres 18 async I/O for backend APIs", pillars, formats, log, now);
    expect(plan.pillarId).toBe("p1");
    expect(plan.formatId).toBe("f2");
    expect(plan.topicWarnings).toEqual([]);
  });
  it("never blocks the user's topic but warns about a recent repeat", () => {
    const log: RotationEntry[] = [{ pillarId: null, formatId: null, topicKey: null, topicText: "Postgres 18 async I/O for backend APIs", topicEmbedding: null, publishedAt: at(3) }];
    const plan = planTopicDraft("Postgres 18 async I/O for backend APIs", pillars, formats, log, now);
    expect(plan.formatId).not.toBeNull();
    expect(plan.topicWarnings.length).toBeGreaterThan(0);
  });
  it("no matching pillar -> null pillar", () => {
    expect(planTopicDraft("Sourdough baking", pillars, formats, [], now).pillarId).toBeNull();
  });
  it("uses all researched findings first, then a few relevant own facts", () => {
    const researched = [
      { id: "w1", fact_text: "PostgreSQL 18 adds async I/O", origin: "research" },
      { id: "w2", fact_text: "PostgreSQL 18 adds uuidv7()", origin: "research" },
    ];
    const ownFacts = [
      { id: "u1", fact_text: "Built a Postgres job queue", origin: "user" },
      { id: "u2", fact_text: "Speaker at a design meetup", origin: "user" },
      { id: "w3", fact_text: "Old research about Postgres 17", origin: "research" },
    ];
    expect(selectFactsForTopic("Postgres 18 async I/O", researched, ownFacts).map((f) => f.id)).toEqual(["w1", "w2", "u1"]);
  });
});

describe("research limits", () => {
  const usage = { draftsThisWeek: 0, sources: 0, copilotThisMonth: 0, llmCallsThisWeek: 0, publishedToday: 0, researchThisWeek: 0 };
  it("free plan: 2 researched topics a week, and the draft limit still applies", () => {
    expect(checkLimit("free", "research", { ...usage, researchThisWeek: 1 }).ok).toBe(true);
    expect(checkLimit("free", "research", { ...usage, researchThisWeek: 2 })).toMatchObject({ ok: false, upgrade: true });
    expect(checkLimit("free", "research", { ...usage, draftsThisWeek: 3 }).ok).toBe(false);
    expect(checkLimit("free", "research", { ...usage, llmCallsThisWeek: 15 }).ok).toBe(false);
  });
  it("paid plans get more research runs", () => {
    expect(checkLimit("creator", "research", { ...usage, researchThisWeek: 19 }).ok).toBe(true);
    expect(checkLimit("creator", "research", { ...usage, researchThisWeek: 20 }).ok).toBe(false);
    expect(checkLimit("pro", "research", { ...usage, researchThisWeek: 59 }).ok).toBe(true);
  });
  it("older usage objects without researchThisWeek count as zero", () => {
    const { researchThisWeek: _r, ...old } = usage;
    void _r;
    expect(checkLimit("free", "research", old).ok).toBe(true);
  });
});

describe("researched sample draft (preview only)", () => {
  it("cites only findings from the real PostgreSQL 18 announcement and passes both gates", () => {
    const { draft, claims, research } = sampleDraft("sample-researched");
    expect(research?.facts.every((f) => f.source_url === PG)).toBe(true);
    expect(draft).toMatchObject({ factcheck_status: "pass", profile_check: "aligned", topic_text: SAMPLE_RESEARCH.topic });
    for (const c of claims.filter((x) => x.verdict === "supported")) expect(research?.facts.some((f) => c.source_fact_ids.includes(f.id))).toBe(true);
  });
});
