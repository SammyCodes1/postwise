// Topic-driven drafts: pure planning helpers (pillar/format choice, fact selection).
import { checkCandidate, type RotationEntry, type Violation } from "./rotation";
import { keywordOverlap } from "./text";

type PillarLite = { id: string; name: string; description?: string | null; active?: boolean };
type FormatLite = { id: string; key: string; requires_media?: boolean };

/**
 * The user chose the topic, so rotation never blocks it. We still pick a format
 * that respects the format rules and surface repeat-topic warnings.
 */
export function planTopicDraft(topic: string, pillars: PillarLite[], formats: FormatLite[], log: RotationEntry[], now = new Date()) {
  const active = pillars.filter((p) => p.active !== false);
  const scored = active
    .map((p) => ({ p, s: keywordOverlap(topic, `${p.name} ${p.description ?? ""}`) }))
    .sort((a, b) => b.s - a.s);
  const pillar = scored[0] && scored[0].s > 0 ? scored[0].p : null;

  const usable = formats.filter((f) => !f.requires_media);
  const ranked = usable
    .map((f) => {
      const v = checkCandidate({ pillarId: pillar?.id ?? null, formatId: f.id, topicText: topic }, log, now);
      const formatProblems = v.filter((x) => x.rule === "format_overused" || x.rule === "same_pillar_format").length;
      const recentUses = log.filter((e) => e.formatId === f.id).length;
      return { f, formatProblems, recentUses };
    })
    .sort((a, b) => a.formatProblems - b.formatProblems || a.recentUses - b.recentUses || a.f.key.localeCompare(b.f.key));
  const format = ranked[0]?.f ?? null;

  const topicWarnings: Violation[] = checkCandidate({ pillarId: null, formatId: null, topicText: topic }, log, now).filter(
    (v) => v.rule === "same_topic" || v.rule === "similar_topic",
  );
  return { pillarId: pillar?.id ?? null, formatId: format?.id ?? null, formatKey: format?.key ?? null, topicWarnings };
}

/** Researched findings first (all of them), then up to `maxUser` of the user's own facts relevant to the topic. */
export function selectFactsForTopic<T extends { id: string; fact_text: string; origin?: string | null }>(
  topic: string,
  researched: T[],
  userFacts: T[],
  maxUser = 6,
): T[] {
  const own = userFacts
    .filter((f) => f.origin !== "research" && !researched.some((r) => r.id === f.id))
    .map((f) => ({ f, s: keywordOverlap(topic, f.fact_text) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, maxUser)
    .map((x) => x.f);
  return [...researched, ...own];
}
