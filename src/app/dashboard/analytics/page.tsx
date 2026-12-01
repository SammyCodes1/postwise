import { BarChart3 } from "lucide-react";
import { BarChart, HBars, SlotHeat } from "@/components/charts";
import { SubmitButton } from "@/components/client";
import { Badge, btn, Card, EmptyState, Eyebrow, FlashMessages, input, Notice, PageHeader, surface } from "@/components/ui";
import { pillarBreakdown, SLOT_BUCKETS, slotHeat, weeklySeries, type ActivityPost } from "@/lib/activity";
import { sampleActivity } from "@/lib/sample";
import { loadActivity } from "@/lib/services/activity";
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
  let activity: ActivityPost[] = [];
  if (s.mode === "live") {
    const [p, r, a] = await Promise.all([
      s.supabase
        .from("publications")
        .select("id, published_at, published_via, post_url, drafts(hook, body), stats_snapshots(*)")
        .eq("user_id", s.user.id)
        .is("error", null)
        .order("published_at", { ascending: false })
        .limit(30),
      s.supabase.from("weekly_reports").select("metrics").eq("user_id", s.user.id).eq("week_start", ws).maybeSingle(),
      loadActivity(s.supabase, s.user.id, 90),
    ]);
    activity = a;
    pubs = (p.data ?? []) as unknown as PubRow[];
    report = (r.data?.metrics as WeeklyMetrics | undefined) ?? null;
  } else {
    activity = sampleActivity(nowMs());
  }
  const sample = s.mode === "preview";
  const weeks = weeklySeries(activity, new Date(nowMs()), tz, 8);
  const totalImp = weeks.reduce((n, w) => n + w.impressions, 0);
  const totalEng = weeks.reduce((n, w) => n + w.engagement, 0);
  const logged = weeks.reduce((n, w) => n + w.logged, 0);
  const postsN = weeks.reduce((n, w) => n + w.posts, 0);
  const wkLabel = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

  return (
    <>
      <PageHeader
        title="Analytics"
        description="LinkedIn doesn't give new apps any analytics, so you log your own numbers (10 seconds per post, or upload a screenshot). This is your data."
      />
      <FlashMessages {...f} />
      <section className="mb-6" aria-labelledby="trends-h">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="trends-h" className="font-display text-xl font-semibold">
            Last 8 weeks
          </h2>
          {sample ? <Badge>Sample data</Badge> : <span className="text-xs text-muted">From the stats you logged ({logged} of {postsN} posts)</span>}
        </div>
        {postsN === 0 ? (
          <EmptyState icon={<BarChart3 />} title="No posts in the last 8 weeks">
            Publish or mark a post as posted, then log its numbers below. Charts fill in as you go.
          </EmptyState>
        ) : (
          <div className="stagger grid gap-4 lg:grid-cols-3">
            <div className={`${surface} p-5 lg:col-span-2`}>
              <div className="mb-4 grid grid-cols-3 gap-3">
                {[
                  ["Posts", postsN.toLocaleString()],
                  ["Impressions", totalImp.toLocaleString()],
                  ["Engagement", totalImp ? `${((totalEng / totalImp) * 100).toFixed(1)}%` : "—"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <Eyebrow>{k}</Eyebrow>
                    <p className="font-display text-2xl font-semibold">{v}</p>
                  </div>
                ))}
              </div>
              <BarChart label="Impressions per week" points={weeks.map((w) => ({ label: wkLabel(w.weekStart), value: w.impressions, note: `${w.posts} posts, ${w.logged} logged` }))} />
            </div>
            <Card title="By pillar" description="Average impressions per post.">
              <HBars label="Average impressions by pillar" rows={pillarBreakdown(activity).map((p) => ({ name: p.name, value: p.avgImpressions, sub: `${p.posts} post${p.posts === 1 ? "" : "s"}` }))} />
            </Card>
            <Card title="Best time slots" description={`Average impressions by weekday and time (${tz}). Empty = no logged posts yet.`} className="lg:col-span-3">
              <SlotHeat label="Average impressions by weekday and time of day" grid={slotHeat(activity, tz)} cols={SLOT_BUCKETS.map((b) => b.label)} />
            </Card>
          </div>
        )}
      </section>
      {env.cmAnalyticsEnabled() ? (
        <div className="mb-4">
          <Notice kind="info">Automatic analytics (Community Management API) is enabled: snapshots at +1h, +3h and +24h are collected for connected accounts.</Notice>
        </div>
      ) : (
        <p className="mb-4 text-xs text-muted">Automatic analytics will switch on if LinkedIn approves our Community Management API application.</p>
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
                  <div key={String(k)} className="rounded-lg bg-paper-2 p-3">
                    <p className="text-muted">{k}</p>
                    <p className="text-lg font-semibold">{v}</p>
                  </div>
                ))}
                {report.bestPost && <p className="col-span-2 text-ink-2">Best post: “{report.bestPost.hook}” ({report.bestPost.impressions.toLocaleString()} impressions)</p>}
              </div>
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/reports/weekly/image?week=${ws}`} alt="Weekly report image" className="w-full rounded-lg border border-line" />
                <a href={`/api/reports/weekly/image?week=${ws}&download=1`} className="mt-2 inline-block text-sm text-accent-ink">
                  Download PNG
                </a>
              </div>
            </div>
          ) : (
            <EmptyState title="No report for this week yet">Log some stats, then refresh.</EmptyState>
          )}
        </Card>
      </div>

      <h2 className="mb-3 mt-8 font-display text-xl font-semibold">Stats check-in</h2>
      {pubs.length === 0 ? (
        <EmptyState icon={<BarChart3 />} title="No published posts yet">When you post (or mark a post as posted), it shows up here so you can log its numbers in 10 seconds.</EmptyState>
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
                      <a href={p.post_url} target="_blank" rel="noreferrer" className="text-accent-ink">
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
                {configured.ai() && (
                  <form action={ocrStats} className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                    <input type="hidden" name="publication_id" value={p.id} />
                    <input type="hidden" name="checkpoint" value={suggested} />
                    <span className="text-muted">or upload a screenshot of the post&apos;s analytics:</span>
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
