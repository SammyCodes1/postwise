import { describe, expect, it } from "vitest";
import { checkCandidate, pickNext, softScore, type RotationEntry } from "@/lib/rotation";
import { topicKey } from "@/lib/text";

const now = new Date("2026-11-30T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

const log: RotationEntry[] = [
  { pillarId: "p1", formatId: "story", topicKey: topicKey("Shipping my first SaaS"), topicText: "Shipping my first SaaS", publishedAt: daysAgo(3) },
  { pillarId: "p2", formatId: "how-to", topicKey: topicKey("Writing clean React hooks"), topicText: "Writing clean React hooks", publishedAt: daysAgo(5) },
  { pillarId: "p3", formatId: "lesson", topicKey: topicKey("Old topic from last month"), topicText: "Old topic from last month", publishedAt: daysAgo(20) },
];

describe("topicKey", () => {
  it("normalises word order, case, punctuation and plurals", () => {
    expect(topicKey("Shipping my FIRST SaaS!")).toBe(topicKey("my first SaaS shipping"));
    expect(topicKey("React hooks")).toBe(topicKey("react hook"));
  });
});

describe("hard rules", () => {
  it("blocks an identical topic within 14 days", () => {
    const v = checkCandidate({ pillarId: "p9", formatId: "question", topicText: "My first SaaS: shipping" }, log, now);
    expect(v.map((x) => x.rule)).toContain("same_topic");
  });

  it("allows the same topic after 14 days", () => {
    const v = checkCandidate({ pillarId: "p9", formatId: "question", topicText: "Old topic from last month" }, log, now);
    expect(v).toEqual([]);
  });

  it("blocks a highly similar topic", () => {
    const v = checkCandidate(
      { pillarId: "p9", formatId: "question", topicText: "x", topicEmbedding: [1, 0, 0] },
      [{ pillarId: "p1", formatId: "story", topicKey: "y", topicText: "y", topicEmbedding: [0.99, 0.1, 0], publishedAt: daysAgo(1) }],
      now,
    );
    expect(v.map((x) => x.rule)).toContain("similar_topic");
  });

  it("does not block dissimilar topics", () => {
    const v = checkCandidate({ pillarId: "p9", formatId: "question", topicText: "Negotiating my first salary in Lagos" }, log, now);
    expect(v).toEqual([]);
  });

  it("blocks a repeated (pillar, format) pair", () => {
    const v = checkCandidate({ pillarId: "p1", formatId: "story", topicText: "Hiring my first contractor" }, log, now);
    expect(v.map((x) => x.rule)).toEqual(["same_pillar_format"]);
  });

  it("blocks a third use of one format within 7 days", () => {
    const l: RotationEntry[] = [
      { pillarId: "a", formatId: "listicle", topicKey: "a", topicText: "alpha tools", publishedAt: daysAgo(1) },
      { pillarId: "b", formatId: "listicle", topicKey: "b", topicText: "beta habits", publishedAt: daysAgo(6) },
    ];
    const v = checkCandidate({ pillarId: "c", formatId: "listicle", topicText: "gamma books" }, l, now);
    expect(v.map((x) => x.rule)).toEqual(["format_overused"]);
    const later = checkCandidate({ pillarId: "c", formatId: "listicle", topicText: "gamma books" }, l, daysAgo(-2));
    expect(later).toEqual([]);
  });
});

describe("pickNext", () => {
  const pillars = [
    { id: "p1", weight: 1, active: true },
    { id: "p2", weight: 3, active: true },
    { id: "p4", weight: 1, active: false },
  ];

  it("prefers higher-weight, longer-unused pillars", () => {
    const r = pickNext(
      [
        { pillarId: "p1", formatId: "lesson", topicText: "Debugging production at 2am" },
        { pillarId: "p2", formatId: "story", topicText: "Mentoring a junior developer" },
      ],
      pillars,
      log,
      now,
    );
    expect(r.ok && r.candidate.pillarId).toBe("p2");
  });

  it("skips inactive pillars", () => {
    const r = pickNext([{ pillarId: "p4", formatId: "lesson", topicText: "anything new" }], pillars, log, now);
    expect(r.ok).toBe(false);
  });

  it("returns a fresh-angle prompt instead of repeating", () => {
    const r = pickNext([{ pillarId: "p1", formatId: "story", topicText: "Shipping my first SaaS" }], pillars, log, now);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.freshAnglePrompt).toMatch(/fresh angle/);
      expect(r.rejected).toHaveLength(1);
    }
  });

  it("soft score grows with time since last use", () => {
    const recent = softScore({ pillarId: "p1", formatId: null, topicText: "" }, pillars, log, now);
    const never = softScore({ pillarId: "p9", formatId: null, topicText: "" }, pillars, log, now);
    expect(never).toBeGreaterThan(recent);
  });
});
