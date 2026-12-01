import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActivityPost } from "../activity";
import { latestSnapshot } from "../reports";

type Row = {
  published_at: string;
  drafts: { hook: string; body: string; pillars: { name: string } | null } | null;
  stats_snapshots: { checkpoint: string; impressions: number | null; reactions: number | null; comments: number | null; reshares: number | null }[];
};

/** The user's published posts in the last `days` days with their latest hand-logged (or API) stats. */
export async function loadActivity(supabase: SupabaseClient, userId: string, days = 70): Promise<ActivityPost[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data } = await supabase
    .from("publications")
    .select("published_at, drafts(hook, body, pillars(name)), stats_snapshots(checkpoint, impressions, reactions, comments, reshares)")
    .eq("user_id", userId)
    .is("error", null)
    .gte("published_at", since)
    .order("published_at", { ascending: false })
    .limit(300);
  return ((data ?? []) as unknown as Row[]).map((r) => {
    const s = latestSnapshot(r.stats_snapshots ?? []);
    return {
      publishedAt: r.published_at,
      hook: r.drafts?.hook || r.drafts?.body.slice(0, 80) || "(post)",
      pillar: r.drafts?.pillars?.name ?? null,
      impressions: s?.impressions ?? null,
      reactions: s?.reactions ?? 0,
      comments: s?.comments ?? 0,
      reshares: s?.reshares ?? 0,
    };
  });
}
