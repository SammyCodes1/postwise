import "server-only";
import { env, configured, NotConfiguredError } from "../env";
import { EMBED_DIM } from "../embeddings";
import { parseResearch, researchPrompt, type ResearchResult, type ResponsesPayload } from "../research";

// Thin OpenAI REST client (Chat Completions + Embeddings). API data is not used
// for training by default. No key -> callers fall back to offline heuristics.
const BASE = "https://api.openai.com/v1";

type Img = { mimeType: string; base64: string };
type GenOpts = { system: string; prompt: string; strong?: boolean; temperature?: number; images?: Img[] };

/** Only the older non-reasoning chat models accept a custom temperature (gpt-5+, gpt-6+ and o-series are reasoning models). */
export function supportsTemperature(model: string): boolean {
  return /^(gpt-4|gpt-3\.5)/i.test(model);
}

async function chat(opts: GenOpts, json: boolean): Promise<string> {
  if (!configured.ai()) throw new NotConfiguredError("OpenAI (AI)");
  const model = opts.strong ? env.openaiModelStrong() : env.openaiModel();
  const content = opts.images?.length
    ? [{ type: "text", text: opts.prompt }, ...opts.images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mimeType};base64,${i.base64}` } }))]
    : opts.prompt;
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: json ? `${opts.system}\nRespond with a single JSON object only.` : opts.system },
      { role: "user", content },
    ],
  };
  if (supportsTemperature(model)) body.temperature = opts.temperature ?? (json ? 0.2 : 0.7);
  if (json) body.response_format = { type: "json_object" };
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.openaiKey()}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`OpenAI request failed (${res.status})`);
  const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
  return data.choices?.[0]?.message?.content ?? "";
}

export async function generateText(opts: GenOpts): Promise<string> {
  return chat(opts, false);
}

export async function generateJson<T>(opts: GenOpts): Promise<T> {
  const raw = (await chat(opts, true)).trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  return JSON.parse(raw) as T;
}

/** 768-dim normalised embedding (text-embedding-3-* supports `dimensions`). */
export async function embed(text: string): Promise<number[] | null> {
  if (!configured.ai()) return null;
  const res = await fetch(`${BASE}/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.openaiKey()}` },
    body: JSON.stringify({ model: env.openaiEmbedModel(), input: text.slice(0, 8000), dimensions: EMBED_DIM }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { data?: { embedding?: number[] }[] };
  const v = data.data?.[0]?.embedding;
  if (!v || v.length !== EMBED_DIM) return null;
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return n ? v.map((x) => x / n) : v;
}

/**
 * Research a topic with the Responses API hosted web_search tool (search is required).
 * Returns only findings whose URL came back from the search itself.
 */
export async function researchTopic(topic: string, fetchImpl: typeof fetch = fetch): Promise<ResearchResult & { model: string }> {
  if (!configured.ai()) throw new NotConfiguredError("OpenAI (topic research)");
  const model = env.openaiResearchModel();
  const body: Record<string, unknown> = {
    model,
    input: researchPrompt(topic),
    tools: [{ type: "web_search", search_context_size: "medium" }],
    tool_choice: "required",
    include: ["web_search_call.action.sources"],
  };
  if (/^(gpt-5|gpt-6|o\d)/i.test(model)) body.reasoning = { effort: "low" };
  const res = await fetchImpl(`${BASE}/responses`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.openaiKey()}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`OpenAI research request failed (${res.status})`);
  const data = (await res.json()) as ResponsesPayload;
  return { ...parseResearch(data), model };
}
