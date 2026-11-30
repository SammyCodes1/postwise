// Deterministic fact-check rules (plan §5.4 step 3). Pure functions, no I/O.
//  - numbers in the claim must appear in the evidence (exact or within a declared rounding)
//  - dates must match
//  - repo names must exist
//  - cert names must match issued certs

export type ExtractedNumber = {
  raw: string;
  value: number;
  kind: "percent" | "money" | "multiplier" | "count";
  qualifier: "exact" | "approx" | "atLeast" | "atMost";
};

const APPROX = /\b(about|around|roughly|approximately|approx\.?|nearly|almost|close to|some)\s*$|~\s*$/i;
const AT_LEAST = /\b(over|more than|above|at least|upwards of|north of)\s*$/i;
const AT_MOST = /\b(under|less than|below|at most|fewer than|up to)\s*$/i;

const NUM_RE =
  /(?:(?<cur>[$€£₦])\s?)?(?<num>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s?(?<suf>k|m|bn|b|million|billion|thousand|%|x|×)?(?<plus>\+)?(?![\w])/gi;

function isYear(n: number, raw: string): boolean {
  return /^\d{4}$/.test(raw) && n >= 1900 && n <= 2100;
}

export function extractNumbers(text: string): ExtractedNumber[] {
  const out: ExtractedNumber[] = [];
  for (const m of text.matchAll(NUM_RE)) {
    const g = m.groups ?? {};
    const numRaw = g.num ?? "";
    let value = Number(numRaw.replace(/,/g, ""));
    if (!Number.isFinite(value)) continue;
    const suf = (g.suf ?? "").toLowerCase();
    if (!g.cur && !suf && isYear(value, numRaw)) continue; // years are dates
    // skip things like "v2", "Q3", "H1" which are labels, not quantities
    const before = text.slice(Math.max(0, (m.index ?? 0) - 1), m.index ?? 0);
    if (/[a-z]/i.test(before) && !g.cur) continue;
    if (suf === "k" || suf === "thousand") value *= 1_000;
    if (suf === "m" || suf === "million") value *= 1_000_000;
    if (suf === "b" || suf === "bn" || suf === "billion") value *= 1_000_000_000;
    const kind: ExtractedNumber["kind"] = suf === "%" ? "percent" : g.cur ? "money" : suf === "x" || suf === "×" ? "multiplier" : "count";
    const prefix = text.slice(0, m.index ?? 0);
    let qualifier: ExtractedNumber["qualifier"] = "exact";
    if (g.plus) qualifier = "atLeast";
    else if (APPROX.test(prefix)) qualifier = "approx";
    else if (AT_LEAST.test(prefix)) qualifier = "atLeast";
    else if (AT_MOST.test(prefix)) qualifier = "atMost";
    out.push({ raw: m[0].trim(), value, kind, qualifier });
  }
  return out;
}

export const APPROX_TOLERANCE = 0.1; // "about 1,000" may be 900–1,100

export function numberSupported(claim: ExtractedNumber, evidence: ExtractedNumber): boolean {
  if (claim.kind !== evidence.kind && !(claim.kind === "count" || evidence.kind === "count")) return false;
  const c = claim.value;
  const e = evidence.value;
  switch (claim.qualifier) {
    case "exact":
      return Math.abs(c - e) < 1e-9 || (e !== 0 && Math.abs(c - e) / Math.abs(e) < 0.005);
    case "approx":
      return e !== 0 ? Math.abs(c - e) / Math.abs(e) <= APPROX_TOLERANCE : c === 0;
    case "atLeast":
      return e >= c;
    case "atMost":
      return e <= c;
  }
}

export type NumberCheck = { claim: string; status: "match" | "mismatch" | "missing"; evidence?: string };

export function checkNumbers(claimText: string, evidenceText: string): NumberCheck[] {
  const claimNums = extractNumbers(claimText);
  const evNums = extractNumbers(evidenceText);
  return claimNums.map((cn) => {
    const hit = evNums.find((en) => numberSupported(cn, en));
    if (hit) return { claim: cn.raw, status: "match", evidence: hit.raw };
    const sameKind = evNums.filter((en) => en.kind === cn.kind);
    return sameKind.length
      ? { claim: cn.raw, status: "mismatch", evidence: sameKind.map((s) => s.raw).join(", ") }
      : { claim: cn.raw, status: "missing" };
  });
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export type ExtractedDate = { raw: string; year: number; month?: number };

export function extractDates(text: string): ExtractedDate[] {
  const out: ExtractedDate[] = [];
  const seen = new Set<string>();
  const iso = /\b(19|20)\d{2}-(0[1-9]|1[0-2])(?:-\d{2})?\b/g;
  for (const m of text.matchAll(iso)) {
    const [y, mo] = m[0].split("-").map(Number);
    out.push({ raw: m[0], year: y, month: mo });
    seen.add(String(m.index));
  }
  const monthYear = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+((?:19|20)\d{2})\b/gi;
  const monthYearSpans: [number, number][] = [];
  for (const m of text.matchAll(monthYear)) {
    const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
    out.push({ raw: m[0], year: Number(m[2]), month });
    monthYearSpans.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  }
  const year = /\b(19\d{2}|20\d{2})\b/g;
  for (const m of text.matchAll(year)) {
    const i = m.index ?? 0;
    if (monthYearSpans.some(([a, b]) => i >= a && i < b)) continue;
    if (/\d-$/.test(text.slice(Math.max(0, i - 3), i)) || text.slice(i + 4, i + 5) === "-") continue; // part of ISO
    out.push({ raw: m[0], year: Number(m[0]) });
  }
  return out;
}

export type DateCheck = { claim: string; status: "match" | "mismatch" | "missing"; evidence?: string };

export function checkDates(claimText: string, evidenceText: string): DateCheck[] {
  const cd = extractDates(claimText);
  const ed = extractDates(evidenceText);
  return cd.map((c) => {
    const hit = ed.find((e) => e.year === c.year && (c.month === undefined || e.month === undefined || e.month === c.month));
    if (hit) return { claim: c.raw, status: "match", evidence: hit.raw };
    return ed.length ? { claim: c.raw, status: "mismatch", evidence: ed.map((e) => e.raw).join(", ") } : { claim: c.raw, status: "missing" };
  });
}

/** Repo names mentioned in a claim: `owner/name`, `name` in backticks, or "repo NAME". */
export function extractRepoMentions(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\b([A-Za-z0-9][\w.-]{0,38})\/([\w.-]{1,100})\b/g)) {
    if (/^(and|or|https?:|www)$/i.test(m[1])) continue;
    if (/^\d+$/.test(m[1]) || /^\d+$/.test(m[2])) continue; // fractions like 24/7
    out.add(`${m[1]}/${m[2]}`.toLowerCase());
  }
  for (const m of text.matchAll(/`([\w.-]{2,100})`/g)) out.add(m[1].toLowerCase());
  for (const m of text.matchAll(/\b(?:repo|repository)\s+(?:called\s+|named\s+)?["“]?([\w.-]{2,100})/gi)) out.add(m[1].toLowerCase());
  return [...out];
}

export type RepoCheck = { repo: string; exists: boolean };

export function checkRepos(claimText: string, knownRepos: string[]): RepoCheck[] {
  const known = knownRepos.map((r) => r.toLowerCase());
  const short = new Set(known.map((r) => r.split("/").pop() ?? r));
  return extractRepoMentions(claimText).map((repo) => ({
    repo,
    exists: known.includes(repo) || short.has(repo.split("/").pop() ?? repo),
  }));
}

const CERT_HINT = /\b(certified|certification|certificate|certificates|credential|accredited|licensed)\b/i;

function certTokens(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !["certified", "certification", "certificate", "the", "a", "an", "in", "of", "and", "i", "am", "my", "got", "earned", "now", "just"].includes(w)),
  );
}

export type CertCheck = { mentioned: boolean; matched: string | null };

/** If the claim mentions a certification, it must match one the user has on file. */
export function checkCerts(claimText: string, knownCerts: string[]): CertCheck {
  if (!CERT_HINT.test(claimText)) return { mentioned: false, matched: null };
  const ct = certTokens(claimText);
  let best: { name: string; score: number } | null = null;
  for (const name of knownCerts) {
    const nt = certTokens(name);
    if (nt.size === 0) continue;
    let inter = 0;
    for (const t of nt) if (ct.has(t)) inter++;
    const score = inter / nt.size;
    if (!best || score > best.score) best = { name, score };
  }
  return { mentioned: true, matched: best && best.score >= 0.6 ? best.name : null };
}

export type DeterministicResult = {
  numbers: NumberCheck[];
  dates: DateCheck[];
  repos: RepoCheck[];
  cert: CertCheck;
  /** Strongest conclusion the rules can draw on their own. */
  verdict: "contradicted" | "unsupported" | "consistent" | "no_checks";
  notes: string[];
};

export function runDeterministicChecks(
  claimText: string,
  evidenceText: string,
  ctx: { repos: string[]; certs: string[] } = { repos: [], certs: [] },
): DeterministicResult {
  const numbers = checkNumbers(claimText, evidenceText);
  const dates = checkDates(claimText, evidenceText);
  const repos = checkRepos(claimText, ctx.repos);
  const cert = checkCerts(claimText, ctx.certs);
  const notes: string[] = [];

  for (const n of numbers) {
    if (n.status === "mismatch") notes.push(`Number "${n.claim}" doesn't match the evidence (${n.evidence}).`);
    if (n.status === "missing") notes.push(`Number "${n.claim}" isn't in any source.`);
  }
  for (const d of dates) {
    if (d.status === "mismatch") notes.push(`Date "${d.claim}" doesn't match the evidence (${d.evidence}).`);
    if (d.status === "missing") notes.push(`Date "${d.claim}" isn't in any source.`);
  }
  for (const r of repos) if (!r.exists) notes.push(`Repo "${r.repo}" wasn't found in your GitHub sources.`);
  if (cert.mentioned && !cert.matched) notes.push("This mentions a certification that doesn't match any cert on file.");

  const anyChecks = numbers.length + dates.length + repos.length > 0 || cert.mentioned;
  let verdict: DeterministicResult["verdict"] = anyChecks ? "consistent" : "no_checks";
  if (numbers.some((n) => n.status === "missing") || dates.some((d) => d.status === "missing")) verdict = "unsupported";
  if (cert.mentioned && !cert.matched) verdict = "unsupported";
  if (
    numbers.some((n) => n.status === "mismatch") ||
    dates.some((d) => d.status === "mismatch") ||
    repos.some((r) => !r.exists)
  ) {
    verdict = "contradicted";
  }
  return { numbers, dates, repos, cert, verdict, notes };
}
