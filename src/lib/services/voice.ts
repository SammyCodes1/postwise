import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { configured } from "../env";
import { generateJson } from "../ai/gemini";
import { STYLE_SYSTEM } from "../ai/prompts";
import type { Profile } from "../types";
import { assertWithinLimit, recordLlm } from "../usage";
import { heuristicStyleCard, type StyleCard } from "../voice";

/** Build (or refresh) the style card from samples + recent edit diffs (plan §5.1). */
export async function buildStyleCard(supabase: SupabaseClient, profile: Profile): Promise<StyleCard> {
  const { data: v } = await supabase.from("voice_profiles").select("*").eq("user_id", profile.id).maybeSingle();
  const samples: string[] = (v?.sample_posts as string[]) ?? [];
  const dont: string[] = (v?.dont_words as string[]) ?? [];
  let card = heuristicStyleCard(samples, dont);
  if (configured.gemini() && samples.length >= 3) {
    try {
      await assertWithinLimit(supabase, profile, "llm");
      const { data: edits } = await supabase
        .from("draft_edits")
        .select("before_text, after_text")
        .eq("user_id", profile.id)
        .order("created_at", { ascending: false })
        .limit(5);
      const editNotes = (edits ?? []).map((e, i) => `--- edit ${i + 1}\nBEFORE: ${String(e.before_text).slice(0, 600)}\nAFTER: ${String(e.after_text).slice(0, 600)}`).join("\n");
      const r = await generateJson<{ summary: string; hookPatterns: string[]; signaturePhrases: string[]; wordsToAvoid: string[] }>({
        system: STYLE_SYSTEM,
        prompt: `POSTS:\n${samples.map((s, i) => `--- post ${i + 1}\n${s}`).join("\n").slice(0, 20_000)}${editNotes ? `\n\nRECENT EDITS THE AUTHOR MADE TO AI DRAFTS (learn from these):\n${editNotes}` : ""}`,
      });
      await recordLlm(supabase, profile.id, "style");
      card = {
        ...card,
        summary: r.summary || card.summary,
        hookPatterns: r.hookPatterns?.length ? r.hookPatterns : card.hookPatterns,
        signaturePhrases: r.signaturePhrases?.length ? r.signaturePhrases : card.signaturePhrases,
        wordsToAvoid: Array.from(new Set([...dont, ...(r.wordsToAvoid ?? [])])),
        source: "llm",
      };
    } catch {
      /* keep heuristic card */
    }
  }
  await supabase.from("voice_profiles").update({ style_card: card, style_summary: card.summary, updated_at: new Date().toISOString() }).eq("user_id", profile.id);
  return card;
}
