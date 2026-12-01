import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkLimit, type Action, type Usage } from "./plans";
import { localDayBounds, weekStart } from "./time";
import type { Profile } from "./types";

type LlmKind = "draft" | "factcheck" | "style" | "extract" | "comment" | "outreach" | "ocr" | "report" | "embed" | "profile" | "align" | "research";

export async function getUsage(supabase: SupabaseClient, profile: Profile, now = new Date()): Promise<Usage> {
  const ws = new Date(`${weekStart(now, profile.timezone)}T00:00:00Z`);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const day = localDayBounds(now, profile.timezone);
  const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
  const [draftsThisWeek, sources, copilotThisMonth, llmCallsThisWeek, publishedToday, researchThisWeek] = await Promise.all([
    count(supabase.from("llm_usage").select("id", { count: "exact", head: true }).eq("user_id", profile.id).eq("kind", "draft").gte("created_at", ws.toISOString())),
    count(supabase.from("sources").select("id", { count: "exact", head: true }).eq("user_id", profile.id).not("type", "in", "(manual,research)")),
    count(supabase.from("llm_usage").select("id", { count: "exact", head: true }).eq("user_id", profile.id).in("kind", ["comment", "outreach"]).gte("created_at", monthStart.toISOString())),
    count(supabase.from("llm_usage").select("id", { count: "exact", head: true }).eq("user_id", profile.id).gte("created_at", ws.toISOString())),
    count(
      supabase
        .from("publications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", profile.id)
        .eq("published_via", "api")
        .is("error", null)
        .gte("published_at", day.start.toISOString())
        .lt("published_at", day.end.toISOString()),
    ),
    count(supabase.from("llm_usage").select("id", { count: "exact", head: true }).eq("user_id", profile.id).eq("kind", "research").gte("created_at", ws.toISOString())),
  ]);
  return { draftsThisWeek, sources, copilotThisMonth, llmCallsThisWeek, publishedToday, researchThisWeek };
}

export async function assertWithinLimit(supabase: SupabaseClient, profile: Profile, action: Action) {
  const usage = await getUsage(supabase, profile);
  const res = checkLimit(profile.plan, action, usage, profile.daily_post_cap);
  if (!res.ok) throw new Error(res.reason);
  return usage;
}

export async function recordLlm(supabase: SupabaseClient, userId: string, kind: LlmKind) {
  await supabase.from("llm_usage").insert({ user_id: userId, kind });
}
