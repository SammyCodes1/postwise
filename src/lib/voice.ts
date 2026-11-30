import { splitSentences } from "./text";

// Voice profile: heuristic style card (always available) that the LLM refines
// when configured (plan §5.1).

export type StyleCard = {
  avgSentenceWords: number;
  avgPostWords: number;
  hookPatterns: string[];
  emojiPerPost: number;
  hashtagsPerPost: number;
  pov: "first-person" | "second-person" | "mixed";
  usesLineBreaks: boolean;
  signaturePhrases: string[];
  wordsToAvoid: string[];
  summary: string;
  source: "heuristic" | "llm";
};

const EMOJI = /\p{Extended_Pictographic}/gu;

export function heuristicStyleCard(samples: string[], dontWords: string[] = []): StyleCard {
  const posts = samples.filter((s) => s.trim().length > 0);
  if (posts.length === 0) {
    return {
      avgSentenceWords: 0,
      avgPostWords: 0,
      hookPatterns: [],
      emojiPerPost: 0,
      hashtagsPerPost: 0,
      pov: "mixed",
      usesLineBreaks: false,
      signaturePhrases: [],
      wordsToAvoid: dontWords,
      summary: "Add a few past posts to build your style card.",
      source: "heuristic",
    };
  }
  const sentences = posts.flatMap((p) => splitSentences(p));
  const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
  const avgSentenceWords = Math.round(sentences.reduce((a, s) => a + words(s), 0) / Math.max(1, sentences.length));
  const avgPostWords = Math.round(posts.reduce((a, p) => a + words(p), 0) / posts.length);
  const emojiPerPost = Number((posts.reduce((a, p) => a + (p.match(EMOJI)?.length ?? 0), 0) / posts.length).toFixed(1));
  const hashtagsPerPost = Number((posts.reduce((a, p) => a + (p.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0), 0) / posts.length).toFixed(1));
  const all = posts.join(" ").toLowerCase();
  const firsts = (all.match(/\b(i|my|me|i'm|i've)\b/g) ?? []).length;
  const seconds = (all.match(/\b(you|your|you're)\b/g) ?? []).length;
  const pov = firsts > seconds * 1.5 ? "first-person" : seconds > firsts * 1.5 ? "second-person" : "mixed";
  const usesLineBreaks = posts.filter((p) => (p.match(/\n/g) ?? []).length >= 3).length >= posts.length / 2;

  const hookPatterns = new Set<string>();
  for (const p of posts) {
    const first = splitSentences(p)[0] ?? "";
    if (/\?$/.test(first)) hookPatterns.add("Opens with a question");
    else if (/^\d/.test(first)) hookPatterns.add("Opens with a number");
    else if (words(first) <= 8) hookPatterns.add("Short punchy first line");
    else if (/^(i|my)\b/i.test(first)) hookPatterns.add("Opens with a personal statement");
    else hookPatterns.add("Opens with a statement");
  }

  const grams = new Map<string, number>();
  for (const p of posts) {
    const toks = p.toLowerCase().replace(/[^a-z'\s]/g, " ").split(/\s+/).filter(Boolean);
    const seen = new Set<string>();
    for (let i = 0; i + 2 < toks.length; i++) {
      const g = `${toks[i]} ${toks[i + 1]} ${toks[i + 2]}`;
      if (!seen.has(g)) {
        seen.add(g);
        grams.set(g, (grams.get(g) ?? 0) + 1);
      }
    }
  }
  const signaturePhrases = [...grams.entries()]
    .filter(([, n]) => n >= Math.max(2, Math.ceil(posts.length * 0.3)))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([g]) => g);

  const summary = [
    `${pov === "first-person" ? "Writes in first person" : pov === "second-person" ? "Talks directly to the reader" : "Mixes I and you"}.`,
    `Sentences average ${avgSentenceWords} words; posts about ${avgPostWords} words.`,
    usesLineBreaks ? "Uses short lines with lots of white space." : "Writes in compact paragraphs.",
    emojiPerPost < 0.5 ? "Rarely uses emoji." : `About ${emojiPerPost} emoji per post.`,
    hashtagsPerPost < 0.5 ? "Rarely uses hashtags." : `About ${hashtagsPerPost} hashtags per post.`,
  ].join(" ");

  return {
    avgSentenceWords,
    avgPostWords,
    hookPatterns: [...hookPatterns],
    emojiPerPost,
    hashtagsPerPost,
    pov,
    usesLineBreaks,
    signaturePhrases,
    wordsToAvoid: dontWords,
    summary,
    source: "heuristic",
  };
}

/** Banned-word check used on every draft. */
export function findBannedWords(text: string, dontWords: string[]): string[] {
  const lower = text.toLowerCase();
  return dontWords.filter((w) => w.trim() && new RegExp(`\\b${w.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower));
}
