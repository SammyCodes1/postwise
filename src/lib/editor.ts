// Pure helpers for the draft workbench: the LinkedIn "see more" fold, claim highlights,
// the approval stepper and the guard on quick AI edits. No I/O, so they're unit-tested.
import { canApprove, type GateDraft } from "./profile";

export type PreviewMode = "desktop" | "mobile";

/** Roughly where LinkedIn cuts a post with "…see more": a character budget or the 3rd line break, whichever comes first. */
export const FOLD = { desktop: { chars: 210, lines: 3 }, mobile: { chars: 140, lines: 3 } } as const;

export function foldIndex(text: string, mode: PreviewMode = "desktop"): number {
  const { chars, lines } = FOLD[mode];
  let nl = -1;
  let seen = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\n") {
      seen++;
      if (seen === lines) {
        nl = i;
        break;
      }
    }
  }
  const byLines = nl === -1 ? text.length : nl;
  const cut = Math.min(chars, byLines, text.length);
  if (cut >= text.length) return text.length;
  // Don't split a word: back up to the last space if it's close.
  const space = text.lastIndexOf(" ", cut);
  return space > cut - 25 && space > 0 ? space : cut;
}

/** The text a reader sees: hook, blank line, body, then hashtags (fact tags removed). */
export function previewText(d: { hook: string; body: string; hashtags: string[] }): string {
  const main = [d.hook.trim(), d.body.trim()].filter(Boolean).join("\n\n").replace(/\s?\[F\d+(?:\s*,\s*F?\d+)*\]/g, "");
  const existing = new Set((main.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.slice(1).toLowerCase()));
  const tags = d.hashtags.map((h) => h.replace(/^#/, "")).filter((h) => h && !existing.has(h.toLowerCase()));
  return tags.length ? `${main}\n\n${tags.map((h) => `#${h}`).join(" ")}` : main;
}

export type HighlightClaim = { id: string; claim_text: string; verdict: "supported" | "unsupported" | "contradicted" | "opinion" };
export type Range = { start: number; end: number; verdict: HighlightClaim["verdict"]; claimId: string };

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ");

/**
 * Finds each claim's text in the editor text (case/space-insensitive, trailing punctuation ignored).
 * Claims that can't be found (edited or paraphrased) are returned in `missing`.
 */
export function claimRanges(text: string, claims: HighlightClaim[]): { ranges: Range[]; missing: string[] } {
  // Map normalised positions back to the original string.
  const map: number[] = [];
  let normText = "";
  let prevSpace = false;
  const skip = new Uint8Array(text.length);
  for (const m of text.matchAll(/\s?\[F\d+(?:\s*,\s*F?\d+)*\]/g)) skip.fill(1, m.index!, m.index! + m[0].length);
  for (let i = 0; i < text.length; i++) {
    if (skip[i]) continue;
    const ch = text[i];
    const isSpace = /\s/.test(ch);
    if (isSpace && prevSpace) continue;
    normText += isSpace ? " " : norm(ch);
    map.push(i);
    prevSpace = isSpace;
  }
  const ranges: Range[] = [];
  const missing: string[] = [];
  for (const c of claims) {
    const needle = norm(c.claim_text.trim()).replace(/[.!?…:;,]+$/, "");
    if (needle.length < 8) {
      missing.push(c.id);
      continue;
    }
    let from = 0;
    let placed = false;
    while (!placed) {
      const at = normText.indexOf(needle, from);
      if (at === -1) break;
      const start = map[at];
      const end = map[at + needle.length - 1] + 1;
      if (!ranges.some((r) => start < r.end && end > r.start)) {
        ranges.push({ start, end, verdict: c.verdict, claimId: c.id });
        placed = true;
      } else from = at + 1;
    }
    if (!placed) missing.push(c.id);
  }
  ranges.sort((a, b) => a.start - b.start);
  return { ranges, missing };
}

export type StepState = "done" | "current" | "blocked" | "todo";
export type GateStep = { key: "profile" | "facts" | "approve"; label: string; state: StepState; detail: string };

/**
 * The three steps shown above a draft: profile fit -> fact-check -> your approval.
 * The approve step is only "current" when canApprove() (the same rule as the DB trigger) says ok.
 */
export function gateSteps(d: GateDraft & { profile_check_reason?: string | null }, hasProfile: boolean, claimCounts?: { supported: number; total: number }): GateStep[] {
  const approved = ["approved", "scheduled", "published"].includes(d.status);
  const profile: GateStep = !hasProfile
    ? { key: "profile", label: "Profile fit", state: "blocked", detail: "Import your LinkedIn profile" }
    : d.profile_check === "aligned"
      ? { key: "profile", label: "Profile fit", state: "done", detail: "Fits your profile and tone" }
      : d.profile_check
        ? { key: "profile", label: "Profile fit", state: "blocked", detail: d.profile_check === "off_topic" ? "Off-topic for your profile" : "Off-tone for your profile" }
        : { key: "profile", label: "Profile fit", state: "current", detail: "Not checked yet" };
  const claimsNote = claimCounts && claimCounts.total ? `${claimCounts.supported} of ${claimCounts.total} factual claims supported` : "";
  const facts: GateStep =
    d.factcheck_status === "pass"
      ? { key: "facts", label: "Fact-check", state: "done", detail: claimsNote || "All clear" }
      : d.factcheck_status === "fail"
        ? { key: "facts", label: "Fact-check", state: "blocked", detail: "A claim contradicts your sources" }
        : d.factcheck_status === "warn"
          ? { key: "facts", label: "Fact-check", state: "blocked", detail: "Some claims need proof" }
          : { key: "facts", label: "Fact-check", state: profile.state === "done" ? "current" : "todo", detail: "Not run yet" };
  const gate = canApprove(d, hasProfile);
  const approve: GateStep = approved
    ? { key: "approve", label: "Your approval", state: "done", detail: d.status === "published" ? "Published" : d.status === "scheduled" ? "Approved and scheduled" : "Approved by you" }
    : gate.ok
      ? { key: "approve", label: "Your approval", state: "current", detail: "Ready: approve the exact text" }
      : { key: "approve", label: "Your approval", state: "todo", detail: "Unlocks when both checks pass" };
  return [profile, facts, approve];
}

export const QUICK_EDITS = {
  tighten_hook: { label: "Tighten hook", instruction: "Rewrite ONLY the hook (first line) to be sharper and shorter (under 120 characters). Keep the body exactly as it is." },
  shorter: { label: "Make it shorter", instruction: "Shorten the body by about a third. Keep the hook. Remove filler, keep every point and fact." },
  plainer: { label: "Plainer words", instruction: "Rewrite with simpler, plainer words and shorter sentences. Keep the meaning, structure and every fact." },
} as const;
export type QuickEditKind = keyof typeof QUICK_EDITS;

const numbersIn = (s: string) => new Set(s.match(/\d+(?:[.,]\d+)?/g) ?? []);
const factTags = (s: string) => new Set(s.match(/\[F\d+\]/g) ?? []);

/** Rejects a quick edit that adds numbers or fact citations that weren't in the original (no invented facts). */
export function checkQuickEdit(before: string, after: string): { ok: true } | { ok: false; reason: string } {
  if (!after.trim()) return { ok: false, reason: "The rewrite came back empty." };
  const nb = numbersIn(before);
  const added = [...numbersIn(after)].filter((n) => !nb.has(n));
  if (added.length) return { ok: false, reason: `The rewrite added numbers that weren't in your draft (${added.slice(0, 3).join(", ")}), so it was discarded.` };
  const fb = factTags(before);
  const newTags = [...factTags(after)].filter((t) => !fb.has(t));
  if (newTags.length) return { ok: false, reason: "The rewrite cited facts your draft didn't, so it was discarded." };
  return { ok: true };
}

export type DraftColumn = "review" | "blocked" | "scheduled" | "published" | "rejected";
export const COLUMNS: { key: DraftColumn; title: string; hint: string }[] = [
  { key: "review", title: "Needs your review", hint: "Both checks passed or still running" },
  { key: "blocked", title: "Blocked", hint: "Fix a claim or the profile fit" },
  { key: "scheduled", title: "Approved & scheduled", hint: "Approved by you" },
  { key: "published", title: "Published", hint: "Live on LinkedIn" },
  { key: "rejected", title: "Rejected", hint: "Restore any time" },
];

/** Board column for a draft. "Blocked" = a failed/warned fact-check or a profile mismatch. */
export function draftColumn(d: GateDraft, hasProfile: boolean): DraftColumn {
  if (d.status === "rejected") return "rejected";
  if (d.status === "published") return "published";
  if (d.status === "approved" || d.status === "scheduled") return "scheduled";
  if (d.status === "failed" || d.factcheck_status === "fail" || d.factcheck_status === "warn" || d.status === "needs_proof") return "blocked";
  if (hasProfile && d.profile_check && d.profile_check !== "aligned") return "blocked";
  return "review";
}
