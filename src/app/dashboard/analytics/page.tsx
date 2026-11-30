import { SubmitButton } from "@/components/client";
import { Badge, btn, Card, EmptyState, FlashMessages, input, Notice, PageHeader } from "@/components/ui";
import { configured, env } from "@/lib/env";
import { flash } from "@/lib/page";
import { latestSnapshot, type WeeklyMetrics } from "@/lib/reports";
import { getAppSession } from "@/lib/session";
import { formatInTz, nowMs, weekStart } from "@/lib/time";
import type { StatsSnapshot } from "@/lib/types";
import { logStats, ocrStats, refreshReport } from "./actions";

export const metadata = { title: "Analytics" };

type PubRow = { id: string; published_at: string; published_via: string; post_url: string | null; drafts: { hook: string; body: string } | null; stats_snapshots: StatsSnapshot[] };

export default async function AnalyticsPage({ searchParams }: PageProps<"/dashboard/analytics">) {
  const f = flash(await searchParams);
  const s = await getAppSession();
  const tz = s.mode === "live" ? s.profile.timezone : "Africa/Lagos";
  let pubs: PubRow[] = [];
  let report: WeeklyMetrics | null = null;
  const ws = weekStart(new Date(nowMs()), tz);
  if (s.mode === "live") {
    const [p, r] = await Promise.all([
      s.supabase
        .from("publications")
        .select("id, published_at, published_via, post_url, drafts(hook, body), stats_snapshots(*)")
        .eq("user_id", s.user.id)
        .is("error", null)
        .order("published_at", { ascending: false })
        .limit(30),
      s.supabase.from("weekly_reports").select("metrics").eq("user_id", s.user.id).eq("week_start", ws).maybeSingle(),
    ]);
    pubs = (p.data ?? []) as unknown as PubRow[];
    report = (r.data?.metrics as WeeklyMetrics | undefined) ?? null;
  }

  return (
    <>
      <PageHeader
        title="Analytics"
        description="LinkedIn doesn't give new apps any analytics, so you log your own numbers (10 seconds per post, or upload a screenshot). This is your data."
      />
      <FlashMessages {...f} />
      {env.cmAnalyticsEnabled() ? (
        <div className="mb-4">
          <Notice kind="info">Automatic analytics (Community Management API) is enabled: snapshots at +1h, +3h and +24h are collected for connected accounts.</Notice>
        </div>
      ) : (
        <p className="mb-4 text-xs text-slate-500">Automatic analytics will switch on if LinkedIn approves our Community Management API application.</p>
      )}

      <div id="report">
        <Card
          title={`Weekly report · week of ${ws}`}
          actions={
            <form action={refreshReport}>
              <SubmitButton className={btn.secondary}>Refresh report</SubmitButton>
            </form>
          }
        >
          {report ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="grid grid-cols-2 gap-3 text-sm">
                {[
                  ["Posts", report.posts],
                  ["Impressions", report.impressions.toLocaleString()],
                  ["Reactions", report.reactions.toLocaleString()],
                  ["Comments", report.comments.toLocaleString()],
                  ["Engagement", `${(report.engagementRate * 100).toFixed(1)}%`],
                  ["Streak", `${report.streakWeeks} week${report.streakWeeks === 1 ? "" : "s"}`],
                ].map(([k, v]) => (
                  <div key={String(k)} className="rounded-lg bg-slate-50 p-3">
                    <p className="text-slate-500">{k}</p>
                    <p className="text-lg font-semibold">{v}</p>
                  </div>
                ))}
                {report.bestPost && <p className="col-span-2 text-slate-600">Best post: “{report.bestPost.hook}” ({report.bestPost.impressions.toLocaleString()} impressions)</p>}
              </div>
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/reports/weekly/image?week=${ws}`} alt="Weekly report image" className="w-full rounded-lg border border-slate-200" />
                <a href={`/api/reports/weekly/image?week=${ws}&download=1`} className="mt-2 inline-block text-sm text-indigo-600">
                  Download PNG
                </a>
              </div>
            </div>
          ) : (
            <EmptyState title="No report for this week yet">Log some stats, then refresh.</EmptyState>
          )}
        </Card>
      </div>

      <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-slate-500">Stats check-in</h2>
      {pubs.length === 0 ? (
        <EmptyState title="No published posts yet" />
      ) : (
        <div className="space-y-3">
          {pubs.map((p) => {
            const latest = latestSnapshot(p.stats_snapshots ?? []);
            const hoursSince = (nowMs() - new Date(p.published_at).getTime()) / 3_600_000;
            const suggested = hoursSince >= 24 * 7 ? "7d" : hoursSince >= 24 ? "24h" : hoursSince >= 3 ? "3h" : "1h";
            return (
              <Card
                key={p.id}
                title={<span className="text-sm">{p.drafts?.hook || p.drafts?.body.slice(0, 90) || "(post)"}</span>}
                description={
                  <span>
                    {formatInTz(p.published_at, tz)} · {p.published_via === "api" ? "via API" : "posted by you"}{" "}
                    {latest ? <Badge color="green">{latest.checkpoint} logged</Badge> : <Badge color="amber">no stats yet</Badge>}{" "}
                    {p.post_url && (
                      <a href={p.post_url} target="_blank" rel="noreferrer" className="text-indigo-600">
                        open post
                      </a>
                    )}
                  </span>
                }
              >
                <form action={logStats} className="grid gap-2 sm:grid-cols-4 lg:grid-cols-8 lg:items-end">
                  <input type="hidden" name="publication_id" value={p.id} />
                  <select name="checkpoint" className={input} defaultValue={suggested}>
                    <option value="1h">1h</option>
                    <option value="3h">3h</option>
                    <option value="24h">24h</option>
                    <option value="7d">7d</option>
                  </select>
                  {(["impressions", "members_reached", "reactions", "comments", "reshares", "saves"] as const).map((k) => (
                    <input key={k} name={k} inputMode="numeric" className={input} placeholder={k.replace("_", " ")} defaultValue={latest?.[k] ?? ""} />
                  ))}
                  <SubmitButton className={btn.primary}>Save</SubmitButton>
                </form>
                {configured.gemini() && (
                  <form action={ocrStats} className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                    <input type="hidden" name="publication_id" value={p.id} />
                    <input type="hidden" name="checkpoint" value={suggested} />
                    <span className="text-slate-500">or upload a screenshot of the post&apos;s analytics:</span>
                    <input type="file" name="screenshot" accept="image/png,image/jpeg,image/webp" className="text-sm" />
                    <SubmitButton className={btn.secondary} pendingText="Reading…">
                      Read numbers
                    </SubmitButton>
                  </form>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
