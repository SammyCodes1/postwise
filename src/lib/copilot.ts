// Comment & outreach co-pilot helpers (plan §5.8). Paste-in only: nothing here
// reads LinkedIn or posts on the user's behalf without a click.

export type CommentLabel = "genuine" | "question" | "spam" | "hostile" | "offer";

const SPAM = /\b(dm me|check (out )?my (profile|page|bio)|click (the )?link|free (crypto|money|followers)|earn \$?\d+|whatsapp me|telegram me|investment opportunity|forex|binary option|guaranteed returns|follow (me|back))\b|https?:\/\/\S+/i;
const OFFER = /\b(recruit(er|ing)?|hiring|job opportunity|open role|position|let'?s (hop on|jump on|get on) a call|book a (call|demo)|our (agency|services|platform)|we (help|offer)|partnership|collaborat(e|ion) opportunity|i can help you (grow|scale)|sponsor)\b/i;
const HOSTILE = /\b(idiot|stupid|dumb|trash|garbage|scam(mer)?|fraud|liar|clown|shut up|nobody cares|who asked|pathetic|loser|fake)\b/i;
const QUESTION = /\?|^\s*(how|what|why|when|where|which|who|can|could|would|do|does|did|is|are)\b/i;

/** Offline classifier; the LLM refines it when configured. Hostile/offer are flagged, never auto-replied. */
export function classifyCommentHeuristic(text: string): CommentLabel {
  if (HOSTILE.test(text)) return "hostile";
  if (SPAM.test(text)) return "spam";
  if (OFFER.test(text)) return "offer";
  if (QUESTION.test(text)) return "question";
  return "genuine";
}

export function labelNeedsCaution(label: CommentLabel): boolean {
  return label === "hostile" || label === "offer" || label === "spam";
}

export const LABEL_HELP: Record<CommentLabel, string> = {
  genuine: "Genuine engagement: a warm, specific reply works well.",
  question: "A question: answer it directly, cite your own experience.",
  spam: "Looks like spam: usually best ignored or hidden on LinkedIn.",
  hostile: "Hostile: flagged. Consider not replying; never auto-replied.",
  offer: "Sales or recruiter offer: flagged. Reply only if you're interested.",
};
