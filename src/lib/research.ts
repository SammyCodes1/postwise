// Parse OpenAI Responses API output from a web_search research call into
// concise findings that each carry a URL the model actually cited or visited.
// Findings whose URL wasn't returned by the search are dropped: no fake facts.

export const MAX_FINDINGS = 6;

export type Finding = { fact_text: string; url: string; title: string | null; excerpt: string | null };
export type ResearchResult = { findings: Finding[]; sources: { url: string; title: string | null }[]; searched: boolean; queries: string[] };

type Annotation = { type?: string; url?: string; title?: string; start_index?: number; end_index?: number };
type OutputItem = {
  type?: string;
  action?: { type?: string; query?: string; queries?: string[]; sources?: { type?: string; url?: string; title?: string }[] };
  content?: { type?: string; text?: string; annotations?: Annotation[] }[];
};
export type ResponsesPayload = { output?: OutputItem[]; output_text?: string };

/** Strip tracking params, fragments and trailing slashes so URLs compare reliably. */
export function normalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref$|ref_src$|fbclid$|gclid$|mc_)/i.test(k)) u.searchParams.delete(k);
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    u.pathname = u.pathname.replace(/\/+$/, "") || "/";
    return u.toString();
  } catch {
    return null;
  }
}

export function outputText(resp: ResponsesPayload): string {
  if (typeof resp.output_text === "string" && resp.output_text) return resp.output_text;
  return (resp.output ?? [])
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text ?? "")
    .join("\n");
}

/** URLs the model cited (url_citation annotations) or the search returned (action.sources). */
export function collectSources(resp: ResponsesPayload): { url: string; title: string | null }[] {
  const out = new Map<string, { url: string; title: string | null }>();
  const add = (url?: string, title?: string) => {
    if (!url) return;
    const n = normalizeUrl(url);
    if (!n) return;
    const prev = out.get(n);
    if (!prev || (!prev.title && title)) out.set(n, { url: url.trim(), title: title?.trim() || prev?.title || null });
  };
  for (const o of resp.output ?? []) {
    if (o.type === "web_search_call") for (const s of o.action?.sources ?? []) add(s.url, s.title);
    if (o.type === "message") for (const c of o.content ?? []) for (const a of c.annotations ?? []) if (a.type === "url_citation") add(a.url, a.title);
  }
  return [...out.values()];
}

export function searchQueries(resp: ResponsesPayload): string[] {
  return (resp.output ?? [])
    .filter((o) => o.type === "web_search_call")
    .flatMap((o) => [o.action?.query, ...(o.action?.queries ?? [])])
    .filter((q): q is string => typeof q === "string" && q.length > 0);
}

function firstJsonObject(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/g, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

const clean = (s: unknown, n: number) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .replace(/\s*\[\d+\]|\s*\(\[[^\]]*\]\([^)]*\)\)/g, "") // drop inline citation markers
    .trim()
    .slice(0, n);

/** Turn a Responses payload into verified findings (max MAX_FINDINGS, one per distinct claim). */
export function parseResearch(resp: ResponsesPayload, max = MAX_FINDINGS): ResearchResult {
  const sources = collectSources(resp);
  const allowed = new Map(sources.map((s) => [normalizeUrl(s.url)!, s]));
  const queries = searchQueries(resp);
  const searched = (resp.output ?? []).some((o) => o.type === "web_search_call");
  const text = outputText(resp);
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const push = (fact: unknown, url: unknown, excerpt: unknown) => {
    const n = typeof url === "string" ? normalizeUrl(url) : null;
    const src = n ? allowed.get(n) : undefined;
    const fact_text = clean(fact, 400);
    if (!src || fact_text.length < 15) return;
    const key = fact_text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ fact_text, url: src.url, title: src.title, excerpt: clean(excerpt, 500) || null });
  };

  const parsed = firstJsonObject(text) as { findings?: { fact?: string; fact_text?: string; url?: string; source_url?: string; quote?: string; excerpt?: string }[] } | null;
  for (const f of parsed?.findings ?? []) push(f.fact ?? f.fact_text, f.url ?? f.source_url, f.quote ?? f.excerpt);

  // Fallback: the sentence each url_citation annotation covers
  if (findings.length === 0) {
    for (const o of resp.output ?? []) {
      if (o.type !== "message") continue;
      for (const c of o.content ?? []) {
        const t = c.text ?? "";
        for (const a of c.annotations ?? []) {
          if (a.type !== "url_citation" || typeof a.start_index !== "number") continue;
          const before = t.slice(0, a.start_index);
          const sentenceStart = Math.max(before.lastIndexOf("\n"), before.search(/[.!?]\s[^.!?]*$/) + 1, 0);
          const sentence = before.slice(sentenceStart).replace(/^[\s\-*•\d.)]+/, "");
          push(sentence, a.url, null);
        }
      }
    }
  }
  return { findings: findings.slice(0, max), sources, searched, queries };
}

export function researchPrompt(topic: string, max = MAX_FINDINGS): string {
  return [
    `Research this topic for a LinkedIn post: "${topic}"`,
    `Search the web, then return ONLY a JSON object: {"findings":[{"fact":string,"url":string,"quote":string}]}`,
    `- ${Math.min(3, max)} to ${max} findings, each one concise, specific, checkable sentence (numbers, dates, names where available).`,
    "- url must be the exact page you got the fact from. quote is a short verbatim excerpt from that page.",
    "- Prefer primary and reputable sources, recent where it matters. No speculation, no facts you did not find.",
    "- Stay strictly on this topic.",
  ].join("\n");
}

export function validateTopic(raw: string): { ok: true; topic: string } | { ok: false; reason: string } {
  const topic = raw.replace(/\s+/g, " ").trim();
  if (topic.length < 4) return { ok: false, reason: "Give a specific topic (at least a few words)." };
  if (topic.length > 200) return { ok: false, reason: "Keep the topic under 200 characters." };
  if (/https?:\/\//i.test(topic)) return { ok: false, reason: "Describe the topic in words rather than pasting a link." };
  return { ok: true, topic };
}
