import { cosine, lexicalEmbedding } from "./embeddings";
import { topicKey } from "./text";

// Topic and format rotation (plan §5.6).

export const ROTATION_RULES = {
  windowDays: 14,
  similarityThreshold: 0.85,
  formatWindowDays: 7,
  maxSameFormatInWindow: 2,
};

export type RotationEntry = {
  pillarId: string | null;
  formatId: string | null;
  topicKey: string | null;
  topicText: string | null;
  topicEmbedding?: number[] | null; // model embedding, if any
  publishedAt: Date;
};

export type Candidate = {
  pillarId: string | null;
  formatId: string | null;
  topicText: string;
  topicEmbedding?: number[] | null;
};

export type Violation =
  | { rule: "same_topic"; detail: string }
  | { rule: "similar_topic"; detail: string; similarity: number }
  | { rule: "same_pillar_format"; detail: string }
  | { rule: "format_overused"; detail: string; count: number };

const DAY = 86_400_000;

export function topicSimilarity(a: { text: string; emb?: number[] | null }, b: { text: string; emb?: number[] | null }): number {
  if (a.emb && b.emb && a.emb.length === b.emb.length) return cosine(a.emb, b.emb);
  return cosine(lexicalEmbedding(a.text), lexicalEmbedding(b.text));
}

/** Hard rules. Returns [] when the candidate may be used. */
export function checkCandidate(
  c: Candidate,
  log: RotationEntry[],
  now: Date = new Date(),
  rules = ROTATION_RULES,
): Violation[] {
  const out: Violation[] = [];
  const since = now.getTime() - rules.windowDays * DAY;
  const recent = log.filter((e) => e.publishedAt.getTime() >= since && e.publishedAt.getTime() <= now.getTime());
  const key = topicKey(c.topicText);

  for (const e of recent) {
    if (key && e.topicKey && e.topicKey === key) {
      out.push({ rule: "same_topic", detail: `Same topic as a post on ${e.publishedAt.toISOString().slice(0, 10)}` });
      continue;
    }
    if (e.topicText) {
      const sim = topicSimilarity({ text: c.topicText, emb: c.topicEmbedding }, { text: e.topicText, emb: e.topicEmbedding });
      if (sim >= rules.similarityThreshold) {
        out.push({ rule: "similar_topic", detail: `Too close to "${e.topicText}"`, similarity: Number(sim.toFixed(3)) });
      }
    }
  }

  if (c.pillarId && c.formatId && recent.some((e) => e.pillarId === c.pillarId && e.formatId === c.formatId)) {
    out.push({ rule: "same_pillar_format", detail: "This pillar + format pair was used in the last 14 days" });
  }

  if (c.formatId) {
    const fSince = now.getTime() - rules.formatWindowDays * DAY;
    const count = log.filter((e) => e.formatId === c.formatId && e.publishedAt.getTime() >= fSince).length;
    if (count >= rules.maxSameFormatInWindow) {
      out.push({ rule: "format_overused", detail: `Format used ${count}× in the last 7 days`, count });
    }
  }
  return out;
}

export type PillarInfo = { id: string; weight: number; active: boolean };

/** Soft score: pillar weight × days since the pillar was last used (capped). Higher is better. */
export function softScore(c: Candidate, pillars: PillarInfo[], log: RotationEntry[], now: Date = new Date()): number {
  const p = pillars.find((x) => x.id === c.pillarId);
  const weight = p ? p.weight : 1;
  const last = log
    .filter((e) => e.pillarId === c.pillarId)
    .reduce<number | null>((m, e) => (m === null || e.publishedAt.getTime() > m ? e.publishedAt.getTime() : m), null);
  const daysSince = last === null ? 30 : Math.min(30, (now.getTime() - last) / DAY);
  return weight * (1 + daysSince);
}

export type PlanResult =
  | { ok: true; candidate: Candidate; score: number; rejected: { candidate: Candidate; violations: Violation[] }[] }
  | { ok: false; freshAnglePrompt: string; rejected: { candidate: Candidate; violations: Violation[] }[] };

/** Pick the best candidate that passes every hard rule, or ask for a fresh angle. */
export function pickNext(candidates: Candidate[], pillars: PillarInfo[], log: RotationEntry[], now: Date = new Date()): PlanResult {
  const rejected: { candidate: Candidate; violations: Violation[] }[] = [];
  let best: { candidate: Candidate; score: number } | null = null;
  const active = new Set(pillars.filter((p) => p.active).map((p) => p.id));
  for (const c of candidates) {
    if (c.pillarId && pillars.length > 0 && !active.has(c.pillarId)) continue;
    const v = checkCandidate(c, log, now);
    if (v.length) {
      rejected.push({ candidate: c, violations: v });
      continue;
    }
    const score = softScore(c, pillars, log, now);
    if (!best || score > best.score) best = { candidate: c, score };
  }
  if (best) return { ok: true, ...best, rejected };
  return {
    ok: false,
    rejected,
    freshAnglePrompt:
      "Every idea we had repeats something you posted in the last 14 days. Give us a fresh angle: a recent win, a mistake, a question your audience asked, or something you changed your mind about.",
  };
}
