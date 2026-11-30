import "server-only";
import { env, configured, NotConfiguredError } from "../env";
import { EMBED_DIM } from "../embeddings";

// Thin Gemini REST client (paid tier: customer data must not go to the free tier).
const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

async function call(model: string, body: unknown): Promise<unknown> {
  if (!configured.gemini()) throw new NotConfiguredError("Gemini (AI)");
  const res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.geminiKey() },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Gemini request failed (${res.status})`);
  }
  return res.json();
}

function textOf(resp: unknown): string {
  const r = resp as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return r.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

export async function generateText(opts: { system: string; prompt: string; strong?: boolean; temperature?: number; images?: { mimeType: string; base64: string }[] }): Promise<string> {
  const parts: Part[] = [{ text: opts.prompt }, ...(opts.images ?? []).map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.base64 } }))];
  const resp = await call(opts.strong ? env.geminiStrong() : env.geminiFast(), {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: opts.temperature ?? 0.7 },
  });
  return textOf(resp);
}

export async function generateJson<T>(opts: { system: string; prompt: string; strong?: boolean; temperature?: number; images?: { mimeType: string; base64: string }[] }): Promise<T> {
  const parts: Part[] = [{ text: opts.prompt }, ...(opts.images ?? []).map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.base64 } }))];
  const resp = await call(opts.strong ? env.geminiStrong() : env.geminiFast(), {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: opts.temperature ?? 0.2, responseMimeType: "application/json" },
  });
  const raw = textOf(resp).trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  return JSON.parse(raw) as T;
}

export async function embed(text: string, taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY" | "SEMANTIC_SIMILARITY" = "SEMANTIC_SIMILARITY"): Promise<number[] | null> {
  if (!configured.gemini()) return null;
  const res = await fetch(`${BASE}/${encodeURIComponent(env.geminiEmbed())}:embedContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.geminiKey() },
    body: JSON.stringify({ content: { parts: [{ text }] }, taskType, outputDimensionality: EMBED_DIM }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { embedding?: { values?: number[] } };
  const v = data.embedding?.values;
  if (!v || v.length !== EMBED_DIM) return null;
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return n ? v.map((x) => x / n) : v;
}
