// Sample data shown ONLY in preview mode (no Supabase configured), so the
// review screen can be explored locally. The profile check is computed live
// by the same offline heuristic the app uses without an OpenAI key.
import { heuristicAlignment, type LinkedInProfile } from "./profile";
import type { Claim, Draft } from "./types";

export const SAMPLE_PROFILE: LinkedInProfile = {
  headline: "Backend engineer · Node.js, Postgres & APIs · Building in public",
  about: "I build backend systems with Node.js and Postgres. I write about API design, databases, queues and what I learn shipping side projects.",
  recent_posts: [
    "I rewrote my job queue in Postgres this weekend.\nNo Redis, no extra service.\nSKIP LOCKED did the heavy lifting.\nHere's what surprised me about retries.",
    "API design lesson I keep relearning:\nreturn the error the client can act on.\nNot a stack trace. Not a vague 500.",
    "Shipped v2 of my scheduler.\nThe first version ran on a daily cron and missed half the slots.\nNow it runs every minute and checks what's due.",
  ],
  topics: ["backend engineering", "postgres", "api design", "node.js", "job queues", "building in public"],
};

const base = {
  user_id: "preview",
  pillar_id: null,
  format_id: null,
  variant_group: null,
  topic_key: null,
  hashtags: ["buildinpublic", "postgres"],
  article_url: null,
  media_path: null,
  approved_at: null,
  scheduled_for: null,
  last_error: null,
  created_at: "2026-12-01T08:00:00Z",
  updated_at: "2026-12-01T08:00:00Z",
  profile_checked_at: "2026-12-01T08:00:00Z",
} satisfies Partial<Draft>;

const SAMPLES: Record<string, Pick<Draft, "id" | "topic_text" | "hook" | "body" | "hashtags">> = {
  sample: {
    id: "sample",
    topic_text: "Moving my scheduler from a daily cron to a per-minute Postgres check",
    hook: "I rewrote my scheduler three times this month.",
    body: "The first version ran on a daily cron and missed half the slots.\nNow pg_cron checks Postgres every minute for posts that are due.\n\nLesson: schedule the check, not the job.",
    hashtags: ["buildinpublic", "postgres"],
  },
  "sample-off-tone": {
    id: "sample-off-tone",
    topic_text: "Postgres queues (hype version)",
    hook: "This Postgres trick is a GAME-CHANGER!!! 🚀🚀🔥",
    body: "Revolutionary queue design that will 10x your backend!!! 🤯🔥 Seriously INSANE results. Stop everything and try SKIP LOCKED today!! 💯🚀",
    hashtags: ["postgres"],
  },
  "sample-off-topic": {
    id: "sample-off-topic",
    topic_text: "Weekend sourdough baking",
    hook: "My sourdough starter finally doubled overnight.",
    body: "Three weeks of feeding flour and water. The crumb was open and the crust crackled. Next weekend: rye loaves and a better oven spring.",
    hashtags: ["baking"],
  },
};

export type ResearchFact = { id: string; fact_text: string; source_url: string; source_title: string | null; evidence_excerpt: string | null };
export type DraftResearch = { topic: string; createdAt: string; facts: ResearchFact[] };

// Real findings quoted from the official PostgreSQL 18 release announcement (posted 2025-09-25).
const PG18 = "https://www.postgresql.org/about/news/postgresql-18-released-3142/";
const PG18_TITLE = "PostgreSQL 18 Released!";
export const SAMPLE_RESEARCH: DraftResearch = {
  topic: "What PostgreSQL 18's asynchronous I/O means for backend developers",
  createdAt: "2026-12-01T08:00:00Z",
  facts: [
    { id: "r1", fact_text: "PostgreSQL 18 was announced by the PostgreSQL Global Development Group on 2025-09-25.", source_url: PG18, source_title: PG18_TITLE, evidence_excerpt: "Posted on 2025-09-25 by PostgreSQL Global Development Group" },
    { id: "r2", fact_text: "PostgreSQL 18 introduces an asynchronous I/O (AIO) subsystem that lets it issue multiple I/O requests concurrently.", source_url: PG18, source_title: PG18_TITLE, evidence_excerpt: "AIO lets PostgreSQL issue multiple I/O requests concurrently instead of waiting for each to finish in sequence." },
    { id: "r3", fact_text: "The new I/O subsystem has demonstrated up to 3x performance improvements when reading from storage.", source_url: PG18, source_title: PG18_TITLE, evidence_excerpt: "a new I/O subsystem that has demonstrated up to 3× performance improvements when reading from storage" },
    { id: "r4", fact_text: "AIO in PostgreSQL 18 supports sequential scans, bitmap heap scans and vacuum.", source_url: PG18, source_title: PG18_TITLE, evidence_excerpt: "AIO operations supported in PostgreSQL 18 include sequential scans, bitmap heap scans, and vacuum." },
    { id: "r5", fact_text: "PostgreSQL 18 adds a uuidv7() function for better indexing and read performance for UUIDs.", source_url: PG18, source_title: PG18_TITLE, evidence_excerpt: "the database-friendly uuidv7() function that provides better indexing and read performance for UUIDs" },
  ],
};

const RESEARCHED = {
  id: "sample-researched",
  topic_text: SAMPLE_RESEARCH.topic,
  hook: "PostgreSQL 18 stopped waiting on disk reads one at a time.",
  body: "The new asynchronous I/O subsystem lets Postgres issue multiple I/O requests concurrently.\nThe release announcement reports up to 3x faster reads from storage, for sequential scans, bitmap heap scans and vacuum.\n\nMy take: before reaching for a cache, check whether your slow job is just a big sequential scan. Upgrading might be the cheaper fix.",
  hashtags: ["postgres", "backend"],
};

export function sampleDraft(id: string): { draft: Draft; claims: Claim[]; research: DraftResearch | null } {
  if (id === RESEARCHED.id) {
    const s = RESEARCHED;
    const a = heuristicAlignment(`${s.hook}\n\n${s.body}\n${s.hashtags.map((h) => `#${h}`).join(" ")}`, SAMPLE_PROFILE);
    const draft: Draft = { ...base, ...s, status: "ready", factcheck_status: "pass", profile_check: a.verdict, profile_check_reason: a.reason, research_source_id: "sample-research" };
    const claim = (n: number, text: string, type: Claim["claim_type"], fact: ResearchFact | null): Claim => ({
      id: `rc${n}`,
      draft_id: s.id,
      claim_text: text,
      claim_type: type,
      verdict: fact ? "supported" : "opinion",
      source_fact_ids: fact ? [fact.id] : [],
      explanation: fact ? `Matches web research: "${fact.fact_text}"` : "Opinion or lesson, so no proof needed.",
      evidence_excerpt: fact?.evidence_excerpt ?? null,
      resolved_by_user: null,
    });
    const f = SAMPLE_RESEARCH.facts;
    const claims = [
      claim(1, "The new asynchronous I/O subsystem lets Postgres issue multiple I/O requests concurrently.", "fact", f[1]),
      claim(2, "The release announcement reports up to 3x faster reads from storage.", "metric", f[2]),
      claim(3, "It covers sequential scans, bitmap heap scans and vacuum.", "fact", f[3]),
      claim(4, "Before reaching for a cache, check whether your slow job is just a big sequential scan.", "opinion", null),
    ];
    return { draft, claims, research: SAMPLE_RESEARCH };
  }
  const s = SAMPLES[id] ?? SAMPLES.sample;
  const a = heuristicAlignment(`${s.hook}\n\n${s.body}\n${s.hashtags.map((h) => `#${h}`).join(" ")}`, SAMPLE_PROFILE);
  const draft: Draft = { ...base, ...s, status: "ready", factcheck_status: "pass", profile_check: a.verdict, profile_check_reason: a.reason, research_source_id: null };
  const claims: Claim[] = [
    { id: "c1", draft_id: s.id, claim_text: s.hook, claim_type: "opinion", verdict: "opinion", source_fact_ids: [], explanation: "Opinion or lesson, so no proof needed.", evidence_excerpt: null, resolved_by_user: null },
  ];
  return { draft, claims, research: null };
}

export const SAMPLE_IDS = [...Object.keys(SAMPLES), RESEARCHED.id];

// Preview-only scheduled posts so the calendar and dashboard can be explored. Dates are
// relative to "now" so they always land in the current week. Approved by "you" in the demo.
const SCHEDULED: { id: string; hook: string; body: string; topic_text: string; dayOffset: number; hourUtc: number; minute: number }[] = [
  { id: "sample-sched-1", hook: "The one Postgres question I ask before adding a cache.", body: "Is the slow part a query I can fix?\nIn my backend work, an index or a smaller result set usually beats a new moving part.", topic_text: "Caching vs fixing the query", dayOffset: 1, hourUtc: 7, minute: 30 },
  { id: "sample-sched-2", hook: "API design: return the error the client can act on.", body: "Not a stack trace. Not a vague 500.\nA code, a message, and what to try next. Good API errors save backend support time.", topic_text: "API error design", dayOffset: 3, hourUtc: 11, minute: 0 },
];

function scheduledSample(s: (typeof SCHEDULED)[number], now: number): Draft {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() + s.dayOffset);
  d.setUTCHours(s.hourUtc, s.minute, 0, 0);
  const a = heuristicAlignment(`${s.hook}\n\n${s.body}`, SAMPLE_PROFILE);
  return {
    ...base,
    id: s.id,
    hook: s.hook,
    body: s.body,
    topic_text: s.topic_text,
    hashtags: ["backend"],
    status: "scheduled",
    factcheck_status: "pass",
    profile_check: a.verdict,
    profile_check_reason: a.reason,
    research_source_id: null,
    approved_at: base.created_at,
    scheduled_for: d.toISOString(),
  };
}

export function isSampleId(id: string) {
  return SAMPLE_IDS.includes(id) || SCHEDULED.some((s) => s.id === id);
}

export function sampleScheduled(id: string, now: number): Draft | null {
  const s = SCHEDULED.find((x) => x.id === id);
  return s ? scheduledSample(s, now) : null;
}

/** Every preview draft, newest first: four waiting for review plus two scheduled. */
export function sampleList(now: number): Draft[] {
  return [...SAMPLE_IDS.map((id) => sampleDraft(id).draft).reverse(), ...SCHEDULED.map((s) => scheduledSample(s, now))];
}

/**
 * Preview-only post history with hand-logged stats, so the dashboard and analytics charts
 * can be explored without an account. Every screen that uses it labels it "Sample data".
 */
export function sampleActivity(now: number): import("./activity").ActivityPost[] {
  const pillars = ["Backend craft", "Building in public", "Postgres"];
  const hooks = ["I rewrote my job queue in Postgres.", "Return the error the client can act on.", "Shipped v2 of my scheduler.", "Why I stopped adding caches first.", "SKIP LOCKED, explained in one post."];
  const offsets = [1, 3, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25, 29, 32, 36, 39, 43, 47, 50, 54];
  return offsets.map((o, i) => {
    const d = new Date(now - o * 86_400_000);
    d.setUTCHours([7, 11, 7, 16][i % 4], 30, 0, 0);
    const imp = 900 + ((i * 7919) % 1400) + (offsets.length - i) * 60;
    return {
      publishedAt: d.toISOString(),
      hook: hooks[i % hooks.length],
      pillar: pillars[i % pillars.length],
      impressions: i % 6 === 5 ? null : imp,
      reactions: Math.round(imp * 0.03),
      comments: Math.round(imp * 0.006),
      reshares: Math.round(imp * 0.002),
    };
  });
}
