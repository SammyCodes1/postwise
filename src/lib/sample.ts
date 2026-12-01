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

export function sampleDraft(id: string): { draft: Draft; claims: Claim[] } {
  const s = SAMPLES[id] ?? SAMPLES.sample;
  const a = heuristicAlignment(`${s.hook}\n\n${s.body}\n${s.hashtags.map((h) => `#${h}`).join(" ")}`, SAMPLE_PROFILE);
  const draft: Draft = { ...base, ...s, status: "ready", factcheck_status: "pass", profile_check: a.verdict, profile_check_reason: a.reason };
  const claims: Claim[] = [
    { id: "c1", draft_id: s.id, claim_text: s.hook, claim_type: "opinion", verdict: "opinion", source_fact_ids: [], explanation: "Opinion or lesson, so no proof needed.", evidence_excerpt: null, resolved_by_user: null },
  ];
  return { draft, claims };
}

export const SAMPLE_IDS = Object.keys(SAMPLES);
