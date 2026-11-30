import "server-only";
import { cmEnabled, CM_DAILY_BUDGET, dueCheckpoints, fetchPostSnapshot } from "../linkedin/cm-analytics";
import type { AdminSupabase } from "../supabase/admin";
import { getAccessToken } from "./linkedin";

/** Collect +1h/+3h/+24h snapshots for API-published posts (flagged off by default). */
export async function collectCmSnapshots(admin: AdminSupabase, now = new Date(), maxCalls = 50) {
  if (!cmEnabled()) return { skipped: true as const };
  const since = new Date(now.getTime() - 26 * 3_600_000).toISOString();
  const { data: pubs } = await admin
    .from("publications")
    .select("id, user_id, linkedin_post_urn, published_at, stats_snapshots(checkpoint, source)")
    .eq("published_via", "api")
    .is("error", null)
    .not("linkedin_post_urn", "is", null)
    .gte("published_at", since);
  let calls = 0;
  const perMember = new Map<string, number>();
  let saved = 0;
  type Row = { id: string; user_id: string; linkedin_post_urn: string; published_at: string; stats_snapshots: { checkpoint: string; source: string }[] };
  for (const p of (pubs ?? []) as Row[]) {
    const existing = (p.stats_snapshots ?? []).filter((s) => s.source === "api").map((s) => s.checkpoint);
    const due = dueCheckpoints(new Date(p.published_at), existing, now);
    if (due.length === 0) continue;
    // 5 metric calls per snapshot; respect Dev-tier budgets
    if (calls + 5 > maxCalls || (perMember.get(p.user_id) ?? 0) + 5 > CM_DAILY_BUDGET.perMember) continue;
    const conn = await getAccessToken(admin, p.user_id, "cm");
    if (!conn) continue;
    try {
      const snap = await fetchPostSnapshot(conn.token, p.linkedin_post_urn);
      calls += 5;
      perMember.set(p.user_id, (perMember.get(p.user_id) ?? 0) + 5);
      const checkpoint = due[due.length - 1].checkpoint; // latest due checkpoint
      await admin.from("stats_snapshots").upsert(
        { user_id: p.user_id, publication_id: p.id, checkpoint, source: "api", captured_at: now.toISOString(), ...snap },
        { onConflict: "publication_id,checkpoint,source" },
      );
      saved++;
    } catch {
      calls += 1;
    }
  }
  return { skipped: false as const, calls, saved };
}
