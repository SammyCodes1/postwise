// LinkedIn "little text format" helpers for the Posts API `commentary` field.
// Reserved characters must be backslash-escaped or the post is truncated/garbled.
// Hashtags use the {hashtag|\#|tag} template so they render as real hashtags.

const RESERVED = /[\\|{}@[\]()<>#*_~]/g;

export function escapeLittleText(s: string): string {
  return s.replace(RESERVED, (c) => `\\${c}`);
}

function hashtagTemplate(tag: string): string {
  return `{hashtag|\\#|${tag}}`;
}

/** Build the final commentary: hook + body (+ hashtags), fact tags stripped. */
export function buildCommentary(input: { hook: string; body: string; hashtags?: string[] }): string {
  const text = [input.hook.trim(), input.body.trim()].filter(Boolean).join("\n\n");
  const existing = new Set<string>();
  const converted = text
    .replace(/\s?\[F\d+(?:\s*,\s*F?\d+)*\]/g, "")
    .split(/(#[\p{L}\p{N}_]+)/u)
    .map((part) => {
      const m = /^#([\p{L}\p{N}_]+)$/u.exec(part);
      if (m) {
        existing.add(m[1].toLowerCase());
        return hashtagTemplate(m[1]);
      }
      return escapeLittleText(part);
    })
    .join("");
  const extra = (input.hashtags ?? [])
    .map((h) => h.replace(/^#/, "").trim())
    .filter((h) => /^[\p{L}\p{N}_]+$/u.test(h) && !existing.has(h.toLowerCase()));
  return extra.length ? `${converted}\n\n${extra.map(hashtagTemplate).join(" ")}` : converted;
}

/** Plain text for copy-paste mode (no escaping, fact tags removed). */
export function buildPlainText(input: { hook: string; body: string; hashtags?: string[] }): string {
  const text = [input.hook.trim(), input.body.trim()].filter(Boolean).join("\n\n").replace(/\s?\[F\d+(?:\s*,\s*F?\d+)*\]/g, "");
  const present = new Set([...text.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1].toLowerCase()));
  const extra = (input.hashtags ?? []).map((h) => h.replace(/^#/, "")).filter((h) => h && !present.has(h.toLowerCase()));
  return extra.length ? `${text}\n\n${extra.map((h) => `#${h}`).join(" ")}` : text;
}

export const LINKEDIN_MAX_COMMENTARY = 3000;

export function postUrlFromUrn(urn: string): string {
  return `https://www.linkedin.com/feed/update/${urn}/`;
}

/**
 * Try to read a comment URN from a pasted LinkedIn comment link
 * (plan §9 Q5: UNCONFIRMED that links always carry it). Returns null if absent.
 */
export function parseCommentUrn(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)linkedin\.com$/.test(u.hostname)) return null;
    const direct = u.searchParams.get("commentUrn");
    if (direct) return decodeURIComponent(direct);
    const m = /urn:li:comment:\([^)]+\)/.exec(decodeURIComponent(u.pathname + u.search));
    return m ? m[0] : null;
  } catch {
    return null;
  }
}
