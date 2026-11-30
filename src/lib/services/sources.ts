import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { configured, env } from "../env";
import { embed, generateJson } from "../ai/gemini";
import { EXTRACT_FACTS_SYSTEM } from "../ai/prompts";
import { toPgVector } from "../embeddings";
import { fetchReadme, fetchRepos, repoFacts, type FactDraft } from "../sources/github";
import { heuristicResumeFacts } from "../sources/resume";
import type { Profile } from "../types";
import { assertWithinLimit, recordLlm } from "../usage";

async function insertFacts(supabase: SupabaseClient, userId: string, sourceId: string, facts: FactDraft[], confirmed = false) {
  if (facts.length === 0) return 0;
  const rows = [];
  let embedded = 0;
  for (const f of facts) {
    const vec = configured.gemini() && embedded < 50 ? await embed(f.fact_text, "RETRIEVAL_DOCUMENT") : null;
    if (vec) embedded++;
    rows.push({ ...f, user_id: userId, source_id: sourceId, user_confirmed: confirmed, embedding: vec ? toPgVector(vec) : null });
  }
  if (embedded) await recordLlm(supabase, userId, "embed");
  const { error } = await supabase.from("source_facts").insert(rows);
  if (error) throw new Error(error.message);
  return rows.length;
}

export async function importGithub(supabase: SupabaseClient, profile: Profile, username: string) {
  await assertWithinLimit(supabase, profile, "source");
  const token = env.githubToken() || undefined;
  const repos = await fetchRepos(username.trim(), token);
  const top = repos.filter((r) => !r.fork && !r.archived).slice(0, 6);
  const readmes: Record<string, string | null> = {};
  for (const r of top) readmes[r.full_name] = await fetchReadme(r.full_name, token);
  const facts = repoFacts(repos, readmes);
  const { data: src, error } = await supabase
    .from("sources")
    .insert({ user_id: profile.id, type: "github", title: `GitHub: ${username}`, uri: `https://github.com/${username}`, fetched_at: new Date().toISOString(), raw_text: null })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const n = await insertFacts(supabase, profile.id, src.id, facts);
  return { sourceId: src.id as string, facts: n };
}

export async function importResume(supabase: SupabaseClient, profile: Profile, file: File) {
  await assertWithinLimit(supabase, profile, "source");
  if (file.type !== "application/pdf") throw new Error("Upload a PDF.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Max 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const path = `${profile.id}/${randomUUID()}.pdf`;
  const up = await supabase.storage.from("sources").upload(path, bytes, { contentType: "application/pdf" });
  if (up.error) throw new Error(`Upload failed: ${up.error.message}`);

  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  const pages = (Array.isArray(text) ? text : [text]).map((t) => String(t));

  let facts: FactDraft[] = [];
  if (configured.gemini()) {
    try {
      const r = await generateJson<{ facts: FactDraft[] }>({
        system: EXTRACT_FACTS_SYSTEM,
        prompt: pages.map((p, i) => `--- page ${i + 1}\n${p}`).join("\n").slice(0, 30_000),
      });
      await recordLlm(supabase, profile.id, "extract");
      facts = (r.facts ?? []).filter((f) => f.fact_text && f.fact_type).map((f) => ({ ...f, confidence: 0.7 }));
    } catch {
      facts = heuristicResumeFacts(pages);
    }
  } else {
    facts = heuristicResumeFacts(pages);
  }
  const { data: src, error } = await supabase
    .from("sources")
    .insert({ user_id: profile.id, type: "resume", title: file.name.slice(0, 120) || "Resume", storage_path: path, raw_text: pages.join("\n\n").slice(0, 100_000), fetched_at: new Date().toISOString() })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const n = await insertFacts(supabase, profile.id, src.id, facts);
  return { sourceId: src.id as string, facts: n };
}

export async function addCert(
  supabase: SupabaseClient,
  profile: Profile,
  input: { title: string; issuer: string; issued: string; credentialId: string; url: string; confirmed: boolean },
) {
  await assertWithinLimit(supabase, profile, "source");
  if (input.url && !/^https:\/\//.test(input.url)) throw new Error("Credential URL must start with https://");
  const { data: src, error } = await supabase
    .from("sources")
    .insert({ user_id: profile.id, type: "cert", title: input.title, uri: input.url || null, verified_by_user: input.confirmed })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const text = [input.title, input.issuer && `issued by ${input.issuer}`, input.issued && `(${input.issued})`, input.credentialId && `credential ID ${input.credentialId}`].filter(Boolean).join(" ");
  await insertFacts(
    supabase,
    profile.id,
    src.id,
    [{ fact_text: input.title + (input.issuer ? ` (${input.issuer})` : ""), fact_type: "cert", evidence_excerpt: text, evidence_locator: input.url || "entered by user", confidence: input.confirmed ? 0.9 : 0.6 }],
    input.confirmed,
  );
  return { sourceId: src.id as string };
}

export async function addManual(supabase: SupabaseClient, profile: Profile, title: string, lines: string[], uri?: string) {
  const type = uri ? "url" : "manual";
  if (uri && !/^https:\/\//.test(uri)) throw new Error("Links must start with https://");
  if (type === "url") await assertWithinLimit(supabase, profile, "source");
  const { data: src, error } = await supabase
    .from("sources")
    .insert({ user_id: profile.id, type, title: title || (type === "url" ? uri : "Brag list"), uri: uri ?? null, verified_by_user: true, raw_text: lines.join("\n") })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const facts: FactDraft[] = lines
    .map((l) => l.replace(/^[-*•]\s*/, "").trim())
    .filter((l) => l.length >= 5)
    .slice(0, 100)
    .map((l) => ({
      fact_text: l,
      fact_type: /\d/.test(l) ? (/\b(19|20)\d{2}\b/.test(l) && !/\d+\s?(%|k|x)/i.test(l) ? "date" : "metric") : "project",
      evidence_excerpt: l,
      evidence_locator: type === "url" ? (uri as string) : "brag list (your own words)",
      confidence: 1,
    }));
  const n = await insertFacts(supabase, profile.id, src.id, facts, true);
  return { sourceId: src.id as string, facts: n };
}
