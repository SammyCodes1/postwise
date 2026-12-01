// LinkedIn profile: topic derivation, alignment check (offline heuristic) and the approval gate.
import { lexicalEmbedding, cosine } from "./embeddings";
import { tokenize } from "./text";

export type LinkedInProfile = {
  headline: string | null;
  about: string | null;
  recent_posts: string[];
  topics: string[];
};

export type AlignmentVerdict = "aligned" | "off_topic" | "off_tone";
export type Alignment = { verdict: AlignmentVerdict; reason: string; source: "llm" | "heuristic" };

export function hasProfileContent(p: Partial<LinkedInProfile> | null | undefined): p is LinkedInProfile {
  return Boolean(p && ((p.headline ?? "").trim() || (p.about ?? "").trim() || (p.recent_posts ?? []).length));
}

const GENERIC = new Set(
  "im ive dont cant wont new year years day days time week work working people thing things lot really today make made get got one two first last also more most much many very can will would could should like love just need want know think every some any all now here there out up down back way well good great best even still help team share post posts linkedin excited happy proud thank thanks learn learned learning".split(" "),
);

/** Offline topic derivation: weighted keyword + hashtag frequency (headline 3x, About 2x, posts 1x). */
export function heuristicTopics(p: Pick<LinkedInProfile, "headline" | "about" | "recent_posts">, max = 8): string[] {
  const score = new Map<string, number>();
  const surface = new Map<string, Map<string, number>>(); // stem key -> display words
  const add = (k: string, w: number) => score.set(k, (score.get(k) ?? 0) + w);
  const words = (t: string) =>
    t
      .toLowerCase()
      .replace(/[^a-z0-9.+#\s-]/g, " ")
      .split(/[\s-]+/)
      .map((w) => w.replace(/^[.#]+|[.]+$/g, ""))
      .filter((w) => w.length > 2 && !/^\d+$/.test(w))
      .map((w) => ({ w, k: tokenize(w)[0] }))
      .filter((x): x is { w: string; k: string } => Boolean(x.k) && !GENERIC.has(x.k) && !GENERIC.has(x.w));
  const feed = (t: string | null | undefined, weight: number) => {
    if (!t) return;
    const clauses = t.replace(/#[A-Za-z][\w]*/g, " ").split(/[,;:·|&()\n!?/]|\.(?:\s|$)|\s(?:and|or|with|about)\s/i).map(words);
    const ws = clauses.flat();
    for (const { w, k } of ws) {
      const m = surface.get(k) ?? new Map<string, number>();
      m.set(w, (m.get(w) ?? 0) + 1);
      surface.set(k, m);
    }
    for (const k of new Set(ws.map((x) => x.k))) add(k, weight);
    const pairs = new Set<string>();
    for (const c of clauses) for (let i = 0; i + 1 < c.length; i++) pairs.add(`${c[i].k} ${c[i + 1].k}`);
    for (const pr of pairs) add(pr, weight * 0.8);
    for (const m of t.matchAll(/#([A-Za-z][\w]{1,40})/g)) {
      const tag = m[1].toLowerCase();
      surface.set(tag, new Map([[tag, 1]]));
      add(tag, weight * 1.5);
    }
  };
  feed(p.headline, 3);
  feed(p.about, 2);
  for (const post of p.recent_posts ?? []) feed(post, 1);
  const show = (k: string) =>
    k
      .split(" ")
      .map((part) => [...(surface.get(part) ?? new Map([[part, 1]])).entries()].sort((a, b) => b[1] - a[1])[0][0])
      .join(" ");
  const ranked = [...score.entries()].filter(([, s]) => s >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const out: string[] = [];
  for (const [k0, s0] of ranked) {
    let k = k0;
    if (!k.includes(" ")) {
      // prefer a strong phrase containing this word ("api design" over "api")
      const phrase = ranked.find(([b, sb]) => b.includes(" ") && b.split(" ").includes(k) && sb >= Math.max(2, s0 * 0.4));
      if (phrase) k = phrase[0];
    }
    // skip anything already covered by a chosen topic
    if (out.some((o) => o === k || o.split(" ").some((w) => k.split(" ").includes(w)))) continue;
    out.push(k);
    if (out.length >= max) break;
  }
  return out.map(show);
}

const HYPE = /\b(game[- ]?changer|revolutionary|revolutioni[sz]e|mind[- ]?blowing|insane|unbelievable|crushing it|10x|disrupt(?:ive|ing)?|guru|hustle|secret sauce|life[- ]?changing|epic)\b/gi;
const EMOJI = /\p{Extended_Pictographic}/gu;

type ToneStats = { emoji: number; exclaim: number; hype: number; caps: number; chars: number };
function toneStats(t: string): ToneStats {
  return {
    emoji: (t.match(EMOJI) ?? []).length,
    exclaim: (t.match(/!/g) ?? []).length,
    hype: (t.match(HYPE) ?? []).length,
    caps: (t.match(/\b[A-Z]{4,}\b/g) ?? []).filter((w) => !/^(HTTP|HTML|JSON|REST|AWS|SQL|API|CSS|NASA|UTC|WAT)$/.test(w)).length,
    chars: Math.max(1, t.length),
  };
}

/** Offline alignment: topic overlap with the profile, then tone vs the user's own past posts. */
export function heuristicAlignment(
  draftText: string,
  profile: LinkedInProfile,
  extraTopics: string[] = [], // e.g. the user's own pillar names
): Alignment {
  const topicText = [profile.headline, profile.about, ...profile.topics, ...extraTopics].filter(Boolean).join(" \n ");
  const profileTerms = new Set(tokenize(topicText).filter((w) => w.length > 2 && !GENERIC.has(w)));
  const postTerms = new Set(tokenize(profile.recent_posts.join(" \n ")).filter((w) => w.length > 2 && !GENERIC.has(w)));
  const draftTerms = [...new Set(tokenize(draftText).filter((w) => w.length > 2 && !GENERIC.has(w)))];
  const hits = draftTerms.filter((w) => profileTerms.has(w));
  const postHits = draftTerms.filter((w) => postTerms.has(w) && !profileTerms.has(w));
  const sim = profile.recent_posts.length ? cosine(lexicalEmbedding(draftText), lexicalEmbedding(profile.recent_posts.join("\n"))) : 0;
  const onTopic = hits.length >= 2 || (hits.length >= 1 && (postHits.length >= 2 || draftTerms.length <= 12)) || sim >= 0.35;
  if (!onTopic) {
    const topics = (profile.topics.length ? profile.topics : [...profileTerms].slice(0, 5)).slice(0, 4).join(", ");
    return { verdict: "off_topic", reason: `Doesn't touch your usual topics${topics ? ` (${topics})` : ""}.`, source: "heuristic" };
  }

  const d = toneStats(draftText);
  const base = toneStats(profile.recent_posts.join("\n"));
  const per1k = (n: number, s: ToneStats) => (n * 1000) / s.chars;
  const havePosts = profile.recent_posts.length > 0;
  const reasons: string[] = [];
  if (d.hype >= 2 && (!havePosts || base.hype === 0)) reasons.push("hype words you don't normally use");
  if (d.emoji >= 4 && (!havePosts || per1k(d.emoji, d) > 3 * Math.max(per1k(base.emoji, base), 1))) reasons.push("far more emoji than your posts");
  if (d.exclaim >= 4 && (!havePosts || per1k(d.exclaim, d) > 3 * Math.max(per1k(base.exclaim, base), 1))) reasons.push("lots of exclamation marks");
  if (d.caps >= 3 && (!havePosts || base.caps === 0)) reasons.push("shouty ALL-CAPS words");
  if (reasons.length) return { verdict: "off_tone", reason: `Sounds unlike you: ${reasons.join(", ")}.`, source: "heuristic" };

  const rawWords = (draftText.toLowerCase().match(/[a-z0-9.+#]+/g) ?? []).map((w) => w.replace(/[.]+$/, "").replace(/^#+/, ""));
  const pretty = (stem: string) => rawWords.find((w) => tokenize(w)[0] === stem) ?? stem;
  const matched = hits.slice(0, 3).map(pretty).join(", ");
  return { verdict: "aligned", reason: matched ? `Fits your profile (${matched}) and your usual tone.` : "Close to your past posts in topic and tone.", source: "heuristic" };
}

export type GateDraft = {
  status: string;
  factcheck_status: string | null;
  profile_check: string | null;
};

/** Mirrors the DB trigger: approve only from ready/failed with fact-check pass AND profile aligned. */
export function canApprove(d: GateDraft, hasProfile: boolean): { ok: boolean; reason: string | null; needsProfile: boolean } {
  if (!["ready", "failed"].includes(d.status)) return { ok: false, reason: d.status === "approved" || d.status === "scheduled" ? null : "Finish the checks first.", needsProfile: false };
  if (!hasProfile) return { ok: false, reason: "Import your LinkedIn profile first so we can check drafts fit it.", needsProfile: true };
  if (d.factcheck_status !== "pass") return { ok: false, reason: "The fact-check must pass first.", needsProfile: false };
  if (d.profile_check == null) return { ok: false, reason: "Run the profile check first.", needsProfile: false };
  if (d.profile_check !== "aligned") return { ok: false, reason: d.profile_check === "off_topic" ? "Off-topic for your profile. Edit it or re-check." : "Off-tone for your profile. Edit it or re-check.", needsProfile: false };
  return { ok: true, reason: null, needsProfile: false };
}

/** Prompt block with the user's profile, next to the voice block. */
export function profileBlock(p: Partial<LinkedInProfile> | null | undefined): string {
  if (!p || !hasProfileContent(p)) return "";
  return [
    p.headline ? `LINKEDIN HEADLINE: ${p.headline}` : "",
    p.about ? `LINKEDIN ABOUT: ${p.about.slice(0, 1500)}` : "",
    p.topics?.length ? `USUAL TOPICS: ${p.topics.join(", ")}` : "",
    "Stay within this person's professional identity and usual topics.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function normalizeVerdict(v: unknown): AlignmentVerdict | null {
  const s = String(v ?? "").toLowerCase().replace(/[\s-]/g, "_");
  return s === "aligned" || s === "off_topic" || s === "off_tone" ? s : null;
}

/** Publish-time re-check of the human-in-the-loop gate (defence in depth). Returns a blocking message or null. */
export function publishGate(d: GateDraft & { approved_at: string | null }): string | null {
  if (!d.approved_at || !["approved", "scheduled"].includes(d.status)) return "Only approved posts can be published.";
  if (d.factcheck_status !== "pass") return "Fact-check must pass before publishing.";
  if (d.profile_check !== "aligned") return "Profile check must be aligned before publishing.";
  return null;
}
