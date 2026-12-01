import { strToU8, zipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { csvRecords, parseCsv, parseLinkedInExport, parseProfileCsv, parseSharesCsv } from "@/lib/linkedin/export";
import { canApprove, heuristicAlignment, heuristicTopics, normalizeVerdict, profileBlock, publishGate, type LinkedInProfile } from "@/lib/profile";
import { SAMPLE_PROFILE, sampleDraft } from "@/lib/sample";

const PROFILE_CSV =
  "\uFEFFFirst Name,Last Name,Maiden Name,Address,Birth Date,Headline,Summary,Industry,Zip Code,Geo Location,Twitter Handles,Websites,Instant Messengers\r\n" +
  'Sammy,Codes,,,,"Backend engineer · Node.js, Postgres & APIs","I build APIs.\nI write about ""boring"" tech that works.",Software Development,,Lagos,,,\r\n';

const SHARES_CSV =
  "Date,ShareLink,ShareCommentary,SharedUrl,MediaUrl,Visibility\n" +
  '2025-01-05 09:00:00,https://www.linkedin.com/feed/update/urn:li:share:1,"Old post about Postgres queues and SKIP LOCKED, which is great.",,,MEMBER_NETWORK\n' +
  '2025-03-10 18:30:00,https://www.linkedin.com/feed/update/urn:li:share:2,"Newest post:\nshipped my scheduler v2 with ""per-minute"" checks.",,,MEMBER_NETWORK\n' +
  "2025-02-01 12:00:00,https://www.linkedin.com/feed/update/urn:li:share:3,,https://example.com,,MEMBER_NETWORK\n";

describe("CSV parsing", () => {
  it("handles quotes, escaped quotes, commas and newlines inside fields, BOM and CRLF", () => {
    const rows = parseCsv('a,b,c\r\n"x, y","he said ""hi""","line1\nline2"\r\n');
    expect(rows).toEqual([
      ["a", "b", "c"],
      ["x, y", 'he said "hi"', "line1\nline2"],
    ]);
    expect(parseCsv("\uFEFFh1,h2\n1,2")).toEqual([
      ["h1", "h2"],
      ["1", "2"],
    ]);
  });
  it("finds the header row after preamble notes", () => {
    const recs = csvRecords("Notes:\nSome note, with comma\n\nDate,ShareCommentary\n2025-01-01,hello there", "ShareCommentary");
    expect(recs).toEqual([{ date: "2025-01-01", sharecommentary: "hello there" }]);
  });
  it("reads Headline and Summary from Profile.csv", () => {
    expect(parseProfileCsv(PROFILE_CSV)).toEqual({ headline: "Backend engineer · Node.js, Postgres & APIs", about: 'I build APIs.\nI write about "boring" tech that works.' });
    expect(parseProfileCsv("Foo,Bar\n1,2")).toEqual({ headline: null, about: null });
  });
  it("reads post text from Shares.csv, newest first, skipping empty commentary", () => {
    const posts = parseSharesCsv(SHARES_CSV);
    expect(posts).toHaveLength(2);
    expect(posts[0]).toBe('Newest post:\nshipped my scheduler v2 with "per-minute" checks.');
    expect(posts[1]).toMatch(/^Old post/);
    expect(parseSharesCsv(SHARES_CSV, 1)).toHaveLength(1);
  });
});

describe("LinkedIn export import", () => {
  it("accepts the export .zip (files in a subfolder) and ignores everything else", () => {
    const zip = zipSync({
      "Basic_LinkedInDataExport_12-01-2026/Profile.csv": strToU8(PROFILE_CSV),
      "Basic_LinkedInDataExport_12-01-2026/Shares.csv": strToU8(SHARES_CSV),
      "Basic_LinkedInDataExport_12-01-2026/Connections.csv": strToU8("First Name,Last Name\nA,B"),
    });
    const r = parseLinkedInExport([{ name: "export.zip", bytes: zip }]);
    expect(r.found).toEqual(["Profile.csv", "Shares.csv"]);
    expect(r.headline).toMatch(/^Backend engineer/);
    expect(r.posts).toHaveLength(2);
  });
  it("detects a zip by magic bytes even without the extension", () => {
    const zip = zipSync({ "Profile.csv": strToU8(PROFILE_CSV) });
    expect(parseLinkedInExport([{ name: "download", bytes: zip }]).found).toEqual(["Profile.csv"]);
  });
  it("accepts the individual CSVs", () => {
    const r = parseLinkedInExport([
      { name: "Profile.csv", bytes: strToU8(PROFILE_CSV) },
      { name: "shares.csv", bytes: strToU8(SHARES_CSV) },
    ]);
    expect(r.found).toEqual(["Profile.csv", "Shares.csv"]);
    expect(r.about).toContain("boring");
  });
  it("only Shares.csv leaves headline/About empty", () => {
    const r = parseLinkedInExport([{ name: "Shares.csv", bytes: strToU8(SHARES_CSV) }]);
    expect(r).toMatchObject({ headline: null, about: null, found: ["Shares.csv"] });
  });
  it("rejects uploads without the files we need, broken zips and oversize files", () => {
    expect(() => parseLinkedInExport([{ name: "Connections.csv", bytes: strToU8("a,b") }])).toThrow(/Profile.csv or Shares.csv/);
    expect(() => parseLinkedInExport([{ name: "x.zip", bytes: strToU8("not a zip") }])).toThrow(/readable/);
    expect(() => parseLinkedInExport([{ name: "Profile.csv", bytes: new Uint8Array(5 * 1024 * 1024 + 1) }])).toThrow(/5 MB/);
  });
});

describe("topics", () => {
  it("derives usual topics from headline, About and posts (keyword fallback)", () => {
    const topics = heuristicTopics({
      headline: "Backend engineer · Postgres & APIs",
      about: "I build Postgres-backed APIs and write about API design.",
      recent_posts: ["Postgres queues with SKIP LOCKED #postgres", "API design: return errors clients can act on #apidesign", "More Postgres tuning notes"],
    });
    expect(topics.length).toBeGreaterThan(0);
    expect(topics).toContain("postgres");
    expect(topics.join(" ")).toMatch(/\bapi/);
    expect(topics.every((t) => /^[a-z0-9.+# ]+$/.test(t))).toBe(true);
  });
});

describe("profile alignment (heuristic)", () => {
  const p: LinkedInProfile = SAMPLE_PROFILE;
  it("aligned when the draft is on the user's topics in their tone", () => {
    const a = heuristicAlignment("Moved my job queue to Postgres. SKIP LOCKED made retries simple. Lesson: keep the API boring.", p);
    expect(a.verdict).toBe("aligned");
    expect(a.reason).toMatch(/Fits your profile|Close to your past posts/);
  });
  it("off_topic when the draft has nothing to do with the profile", () => {
    const a = heuristicAlignment("My sourdough starter finally doubled overnight. The crumb was open and the crust crackled.", p);
    expect(a.verdict).toBe("off_topic");
    expect(a.reason).toMatch(/usual topics/);
  });
  it("off_tone when on topic but hype-heavy compared with past posts", () => {
    const a = heuristicAlignment("This Postgres queue trick is a GAME-CHANGER!!! 🚀🚀🔥 Revolutionary API design, INSANE results!! 💯", p);
    expect(a.verdict).toBe("off_tone");
    expect(a.reason).toMatch(/Sounds unlike you/);
  });
  it("pillar names count as on-topic", () => {
    const text = "Training for my first marathon: pacing, long runs and recovery meals that actually worked.";
    expect(heuristicAlignment(text, p).verdict).toBe("off_topic");
    expect(heuristicAlignment(text, p, ["marathon training", "running"]).verdict).toBe("aligned");
  });
  it("the preview samples show each verdict", () => {
    expect(sampleDraft("sample").draft.profile_check).toBe("aligned");
    expect(sampleDraft("sample-off-tone").draft.profile_check).toBe("off_tone");
    expect(sampleDraft("sample-off-topic").draft.profile_check).toBe("off_topic");
  });
  it("normalizes LLM verdicts", () => {
    expect(normalizeVerdict("Off-topic")).toBe("off_topic");
    expect(normalizeVerdict("off tone")).toBe("off_tone");
    expect(normalizeVerdict("ALIGNED")).toBe("aligned");
    expect(normalizeVerdict("maybe")).toBeNull();
  });
});

describe("approval gate", () => {
  const ready = { status: "ready", factcheck_status: "pass", profile_check: "aligned" };
  it("allows approve only with fact-check pass AND profile aligned", () => {
    expect(canApprove(ready, true).ok).toBe(true);
    expect(canApprove({ ...ready, status: "failed" }, true).ok).toBe(true);
    expect(canApprove({ ...ready, factcheck_status: "warn" }, true)).toMatchObject({ ok: false, reason: expect.stringMatching(/fact-check/i) });
    expect(canApprove({ ...ready, profile_check: "off_topic" }, true)).toMatchObject({ ok: false, reason: expect.stringMatching(/Off-topic/) });
    expect(canApprove({ ...ready, profile_check: "off_tone" }, true)).toMatchObject({ ok: false, reason: expect.stringMatching(/Off-tone/) });
    expect(canApprove({ ...ready, profile_check: null }, true).ok).toBe(false);
    expect(canApprove({ ...ready, status: "drafted" }, true).ok).toBe(false);
  });
  it("blocks approval and points to import when no profile exists", () => {
    expect(canApprove(ready, false)).toMatchObject({ ok: false, needsProfile: true, reason: expect.stringMatching(/Import your LinkedIn profile/) });
  });
  it("publish re-checks the same gate", () => {
    const ok = { status: "approved", factcheck_status: "pass", profile_check: "aligned", approved_at: "2026-12-01T00:00:00Z" };
    expect(publishGate(ok)).toBeNull();
    expect(publishGate({ ...ok, status: "scheduled" })).toBeNull();
    expect(publishGate({ ...ok, approved_at: null })).toMatch(/approved/);
    expect(publishGate({ ...ok, factcheck_status: "warn" })).toMatch(/Fact-check/);
    expect(publishGate({ ...ok, profile_check: "off_tone" })).toMatch(/Profile check/);
    expect(publishGate({ ...ok, profile_check: null })).toMatch(/Profile check/);
  });
});

describe("prompt profile block", () => {
  it("includes headline, About and topics; empty without a profile", () => {
    const b = profileBlock(SAMPLE_PROFILE);
    expect(b).toContain("LINKEDIN HEADLINE: Backend engineer");
    expect(b).toContain("LINKEDIN ABOUT:");
    expect(b).toContain("USUAL TOPICS: backend engineering, postgres");
    expect(profileBlock(null)).toBe("");
  });
});

describe("OpenAI client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("calls Chat Completions in JSON mode with the configured model and bearer key", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("OPENAI_MODEL", "");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"verdict":"aligned","reason":"ok"}' } }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { generateJson } = await import("@/lib/ai/openai");
    await expect(generateJson({ system: "sys", prompt: "p" })).resolves.toEqual({ verdict: "aligned", reason: "ok" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ model: "gpt-6-luna", response_format: { type: "json_object" } });
    expect(body.temperature).toBeUndefined(); // gpt-6-luna is a reasoning model
    expect(body.messages[0].content).toMatch(/JSON/);
  });
  it("embeddings request 768 dimensions and come back normalized", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const vec = Array.from({ length: 768 }, (_, i) => (i === 0 ? 3 : i === 1 ? 4 : 0));
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: [{ embedding: vec }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { embed } = await import("@/lib/ai/openai");
    const v = await embed("hello");
    expect(v![0]).toBeCloseTo(0.6);
    expect(v![1]).toBeCloseTo(0.8);
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body).toMatchObject({ model: "text-embedding-3-small", dimensions: 768 });
  });
  it("without a key: generate throws NotConfigured, embed returns null, no network", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { embed, generateJson, supportsTemperature } = await import("@/lib/ai/openai");
    await expect(generateJson({ system: "s", prompt: "p" })).rejects.toThrow(/not configured/);
    expect(await embed("x")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(supportsTemperature("gpt-4o-mini")).toBe(true);
    expect(supportsTemperature("o3-mini")).toBe(false);
    expect(supportsTemperature("gpt-5-mini")).toBe(false);
  });
});
