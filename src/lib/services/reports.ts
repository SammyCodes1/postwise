import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeWeeklyMetrics, latestSnapshot, type ReportPost, type WeeklyMetrics } from "../reports";
import { weekStart } from "../time";

/** Build (and upsert) the weekly report for a user from their logged stats. */
export async function buildWeeklyReport(supabase: SupabaseClient, userId: string, tz: string, ref: Date = new Date()): Promise<WeeklyMetrics> {
  const ws = weekStart(ref, tz);
  const start = new Date(`${ws}T00:00:00Z`);
  const end = new Date(start.getTime() + 7 * 86_400_000);
  const { data: pubs } = await supabase
    .from("publications")
    .select("id, published_at, draft_id, drafts(hook, pillars(name), formats(label)), stats_snapshots(checkpoint, impressions, reactions, comments, reshares)")
    .eq("user_id", userId)
    .is("error", null)
    .gte("published_at", start.toISOString())
    .lt("published_at", end.toISOString());

  type Row = {
    id: string;
    published_at: string;
    drafts: { hook: string; pillars: { name: string } | null; formats: { label: string } | null } | null;
    stats_snapshots: { checkpoint: string; impressions: number | null; reactions: number | null; comments: number | null; reshares: number | null }[];
  };
  const posts: ReportPost[] = ((pubs ?? []) as unknown as Row[]).map((p) => {
    const s = latestSnapshot(p.stats_snapshots ?? []);
    return {
      publicationId: p.id,
      publishedAt: new Date(p.published_at),
      hook: p.drafts?.hook ?? "(post)",
      pillar: p.drafts?.pillars?.name ?? null,
      format: p.drafts?.formats?.label ?? null,
      impressions: s?.impressions ?? 0,
      reactions: s?.reactions ?? 0,
      comments: s?.comments ?? 0,
      reshares: s?.reshares ?? 0,
    };
  });

  const { data: history } = await supabase
    .from("publications")
    .select("published_at")
    .eq("user_id", userId)
    .is("error", null)
    .gte("published_at", new Date(start.getTime() - 52 * 7 * 86_400_000).toISOString());
  const weeks = Array.from(new Set((history ?? []).map((h) => weekStart(new Date(h.published_at), tz))));
  const metrics = computeWeeklyMetrics(ws, posts, weeks);
  await supabase.from("weekly_reports").upsert({ user_id: userId, week_start: ws, metrics, image_path: `/api/reports/weekly/image?week=${ws}` }, { onConflict: "user_id,week_start" });
  return metrics;
}
