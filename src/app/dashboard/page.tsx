import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CalendarDays, Check, Flame, Sparkles } from "lucide-react";
import { DayHeat, Sparkline } from "@/components/charts";
import { SubmitButton } from "@/components/client";
import { GateDots } from "@/components/gate-stepper";
import { Badge, btn, ButtonLink, Card, cx, EmptyState, Eyebrow, FlashMessages, Meter, surface } from "@/components/ui";
import { dailyHeat, trend, weeklySeries, type ActivityPost } from "@/lib/activity";
import { addDays, dayKey } from "@/lib/calendar";
import { gateSteps } from "@/lib/editor";
import { configured } from "@/lib/env";
import { planOf } from "@/lib/plans";
import { canApprove } from "@/lib/profile";
import { streakWeeks } from "@/lib/reports";
import { sampleActivity, sampleList } from "@/lib/sample";
import { suggestSlots } from "@/lib/schedule";
import { loadActivity } from "@/lib/services/activity";
import { getAppSession } from "@/lib/session";
import { flash } from "@/lib/page";
import { formatInTz, nowMs, tzOffsetMs, weekStart } from "@/lib/time";
import type { Draft } from "@/lib/types";
import { getUsage } from "@/lib/usage";
import { approveDraft, generateAction } from "./drafts/actions";

export const metadata = { title: "Today" };

type QueueDraft = Pick<Draft, "id" | "hook" | "body" | "status" | "factcheck_status" | "profile_check" | "topic_text" | "research_source_id">;

function greeting(now: Date, tz: string) {
  const h = new Date(now.getTime() + tzOffsetMs(now, tz)).getUTCHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function Today({ searchParams }: PageProps<"/dashboard">) {
  const f = flash(await searchParams);
  const s = await getAppSession();
  if (s.mode === "live" && !s.profile.consented_at) redirect("/dashboard/onboarding");

  const now = new Date(nowMs());
  const tz = s.mode === "live" ? s.profile.timezone : "Africa/Lagos";
  const plan = planOf(s.mode === "live" ? s.profile.plan : "free");
  let checklist = { profile: true, voice: true, pillars: true, sources: true, linkedin: true };
  let queue: QueueDraft[] = [];
  let scheduled: { id: string; hook: string; scheduled_for: string }[] = [];
  let activity: ActivityPost[] = [];
  let usage = { draftsThisWeek: 0, sources: 0, copilotThisMonth: 0, llmCallsThisWeek: 0, publishedToday: 0, researchThisWeek: 0 };
  let factRate: { pass: number; total: number } = { pass: 0, total: 0 };
  let hasProfile = true;
  const name = s.mode === "live" ? (s.profile.display_name?.split(" ")[0] ?? "") : "";

  if (s.mode === "live") {
    const db = s.supabase;
    const uid = s.user.id;
    const head = { count: "exact" as const, head: true };
    const since30 = new Date(now.getTime() - 30 * 86_400_000).toISOString();
    const [liProfile, voice, pillars, sources, conn, q, sch, act, u, checked] = await Promise.all([
      db.from("linkedin_profiles").select("user_id", head).eq("user_id", uid),
      db.from("voice_profiles").select("id", head).eq("user_id", uid),
      db.from("pillars").select("id", head).eq("user_id", uid),
      db.from("sources").select("id", head).eq("user_id", uid),
      db.from("linkedin_connections").select("id", head).eq("user_id", uid).eq("status", "active"),
      db.from("drafts").select("id, hook, body, status, factcheck_status, profile_check, topic_text, research_source_id").eq("user_id", uid).in("status", ["drafted", "needs_proof", "ready"]).order("created_at", { ascending: false }).limit(6),
      db.from("drafts").select("id, hook, body, scheduled_for").eq("user_id", uid).eq("status", "scheduled").order("scheduled_for").limit(30),
      loadActivity(db, uid, 70),
      getUsage(db, s.profile),
      db.from("drafts").select("factcheck_status").eq("user_id", uid).not("factcheck_status", "is", null).gte("created_at", since30).limit(500),
    ]);
    checklist = { profile: (liProfile.count ?? 0) > 0, voice: (voice.count ?? 0) > 0, pillars: (pillars.count ?? 0) > 0, sources: (sources.count ?? 0) > 0, linkedin: (conn.count ?? 0) > 0 };
    hasProfile = checklist.profile;
    queue = (q.data ?? []) as QueueDraft[];
    scheduled = (sch.data ?? []).map((d) => ({ id: d.id, hook: d.hook || d.body.slice(0, 80), scheduled_for: d.scheduled_for }));
    activity = act;
    usage = { ...usage, ...u };
    const rows = (checked.data ?? []) as { factcheck_status: string }[];
    factRate = { pass: rows.filter((r) => r.factcheck_status === "pass").length, total: rows.length };
  } else {
    const list = sampleList(now.getTime());
    queue = list.filter((d) => ["drafted", "needs_proof", "ready"].includes(d.status));
    scheduled = list.filter((d) => d.status === "scheduled").map((d) => ({ id: d.id, hook: d.hook, scheduled_for: d.scheduled_for! }));
    activity = sampleActivity(now.getTime());
    factRate = { pass: queue.filter((d) => d.factcheck_status === "pass").length, total: queue.length };
  }

  const sample = s.mode === "preview";
  const heat = dailyHeat(activity, now, tz, 28);
  const weeks = weeklySeries(activity, now, tz, 8);
  const streak = streakWeeks(activity.map((a) => weekStart(new Date(a.publishedAt), tz)), weekStart(now, tz));
  const imp7 = activity.filter((a) => new Date(a.publishedAt).getTime() > now.getTime() - 7 * 86_400_000).reduce((n, a) => n + (a.impressions ?? 0), 0);
  const prev7 = activity.filter((a) => { const t = new Date(a.publishedAt).getTime(); return t <= now.getTime() - 7 * 86_400_000 && t > now.getTime() - 14 * 86_400_000; }).reduce((n, a) => n + (a.impressions ?? 0), 0);
  const impTrend = trend([prev7, imp7]);
  const perf = activity.filter((a) => a.impressions !== null).map((a) => ({ publishedAt: new Date(a.publishedAt), impressions: a.impressions! }));
  const best = suggestSlots(perf, tz, 1)[0];
  const today = dayKey(now, tz);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const posts28 = heat.reduce((n, d) => n + d.count, 0);
  const steps = [
    { done: checklist.profile, label: "Import your LinkedIn profile", href: "/dashboard/voice#linkedin-profile" },
    { done: checklist.voice, label: "Teach Postwise your voice", href: "/dashboard/voice" },
    { done: checklist.pillars, label: "Pick 2–4 content pillars", href: "/dashboard/voice#pillars" },
    { done: checklist.sources, label: "Add a source (GitHub, resume, certs)", href: "/dashboard/sources" },
    { done: checklist.linkedin, label: "Connect LinkedIn (optional)", href: "/dashboard/settings#linkedin" },
  ];
  const setupLeft = steps.filter((x) => !x.done).length;
  const ready = queue.filter((d) => canApprove(d, hasProfile).ok).length;

  return (
    <>
      <FlashMessages {...f} />
      <div className="stagger grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className={cx(surface, "relative overflow-hidden p-6")}>
          <div className="pointer-events-none absolute -bottom-24 -right-16 h-72 w-72 rounded-full bg-[radial-gradient(var(--accent-soft),transparent_70%)]" aria-hidden />
          <Eyebrow>{formatInTz(now, tz, { weekday: "long", day: "numeric", month: "short", timeStyle: undefined, dateStyle: undefined })} · {tz.split("/").pop()?.replace("_", " ")}</Eyebrow>
          <h1 className="mt-2 font-display text-[34px] font-semibold leading-[1.1] text-ink">
            {greeting(now, tz)}
            {name ? `, ${name}` : ""}.
            <br />
            {queue.length ? `${queue.length} draft${queue.length === 1 ? " is" : "s are"} waiting on you.` : "Your review queue is clear."}
          </h1>
          <p className="relative mt-2 max-w-xl text-sm text-ink-2">
            {best ? (
              <>
                Your best slot is <strong className="text-ink">{String(best.hour).padStart(2, "0")}:00</strong> ({best.reason.replace(/\.$/, "")}).{" "}
              </>
            ) : null}
            Everything here is in your voice and checked against your proof. Nothing posts until you approve it.
          </p>
          <div className="relative mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-paper p-3">
            <Badge color="accent">
              <Sparkles aria-hidden className="h-3 w-3" /> Today&apos;s idea
            </Badge>
            <p className="min-w-0 flex-1 text-sm text-ink-2">Postwise picks a pillar and format with your rotation rules, then writes 2 variants.</p>
            <form action={generateAction}>
              <SubmitButton className={btn.ink} pendingText="Writing…">
                {configured.ai() ? "Draft it" : "Draft it (needs key)"} <ArrowRight aria-hidden className="h-4 w-4" />
              </SubmitButton>
            </form>
          </div>
        </section>

        <section className={cx(surface, "p-6")}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <Eyebrow>Posting rhythm</Eyebrow>
              <p className="mt-1 flex items-center gap-2 font-display text-[26px] font-semibold">
                {streak}-week streak {streak > 0 && <Flame aria-hidden className="h-6 w-6 text-accent" />}
              </p>
            </div>
            {sample ? <Badge>Sample data</Badge> : streak > 0 ? <Badge color="green">On track</Badge> : <Badge color="amber">Post this week</Badge>}
          </div>
          <div className="my-4">
            <DayHeat days={heat} label="Posts per day, last 28 days" />
          </div>
          <div className="flex justify-between text-xs text-muted">
            <span>Last 28 days · {posts28} post{posts28 === 1 ? "" : "s"}</span>
            <span className="inline-flex items-center gap-1">
              less <i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-line" /> <i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-heat-1" />
              <i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-heat-2" /> <i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-accent" /> more
            </span>
          </div>
        </section>
      </div>

      <div className="stagger mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link href="/dashboard/drafts" className={cx(surface, "lift block p-4")}>
          <Eyebrow>Awaiting review</Eyebrow>
          <p className="mt-1 font-display text-[32px] font-semibold leading-tight">{queue.length}</p>
          <p className="text-xs text-muted">{ready} ready to approve</p>
        </Link>
        <Link href="/dashboard/calendar" className={cx(surface, "lift block p-4")}>
          <Eyebrow>Scheduled</Eyebrow>
          <p className="mt-1 font-display text-[32px] font-semibold leading-tight">{scheduled.length}</p>
          <p className="text-xs text-muted">{scheduled[0] ? `Next: ${formatInTz(scheduled[0].scheduled_for, tz, { weekday: "short", hour: "2-digit", minute: "2-digit", dateStyle: undefined, timeStyle: undefined })}` : "Nothing scheduled"}</p>
        </Link>
        <Link href="/dashboard/analytics" className={cx(surface, "lift block p-4")}>
          <Eyebrow>Impressions · 7 days</Eyebrow>
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="mt-1 font-display text-[32px] font-semibold leading-tight">{imp7 >= 10000 ? `${(imp7 / 1000).toFixed(1)}k` : imp7.toLocaleString()}</p>
              <p className="text-xs text-muted">
                {impTrend === null ? "From stats you log" : <span className={impTrend >= 0 ? "font-semibold text-proof" : "font-semibold text-bad"}>{impTrend >= 0 ? "▲" : "▼"} {Math.abs(impTrend)}% vs previous 7 days</span>}
              </p>
            </div>
            <Sparkline values={weeks.map((w) => w.impressions)} label="Weekly impressions, last 8 weeks" />
          </div>
        </Link>
        <Link href="/dashboard/drafts" className={cx(surface, "lift block p-4")}>
          <Eyebrow>Fact-check pass rate</Eyebrow>
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="mt-1 font-display text-[32px] font-semibold leading-tight">{factRate.total ? `${Math.round((factRate.pass / factRate.total) * 100)}%` : "—"}</p>
              <p className="text-xs text-muted">{factRate.total ? `${factRate.pass} of ${factRate.total} drafts, 30 days` : "No checked drafts yet"}</p>
            </div>
            <Sparkline tone="proof" values={weeks.map((w) => w.posts)} label="Posts per week, last 8 weeks" />
          </div>
        </Link>
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Card
          title="Review queue"
          actions={
            <Link href="/dashboard/drafts" className="text-xs font-semibold text-accent-ink hover:underline">
              Profile → Facts → You · All drafts
            </Link>
          }
        >
          {queue.length === 0 ? (
            <EmptyState title="Nothing waiting" icon={<Check />} action={<ButtonLink href="/dashboard/drafts#topic">Draft from a topic</ButtonLink>}>
              New drafts land here after the profile check and fact-check.
            </EmptyState>
          ) : (
            <ul className="-my-1 divide-y divide-line">
              {queue.slice(0, 5).map((d) => {
                const ok = canApprove(d, hasProfile).ok;
                return (
                  <li key={d.id} className="flex items-center gap-3 py-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#f59e0b] to-[#c93c1f] text-sm font-bold text-white" aria-hidden>
                      {(d.hook || d.body).slice(0, 1).toUpperCase()}
                    </span>
                    <Link href={`/dashboard/drafts/${d.id}`} className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink hover:underline">{d.hook || d.body.slice(0, 80)}</p>
                      <p className="truncate text-xs text-muted">
                        {d.research_source_id ? "Topic research · " : ""}
                        {d.topic_text}
                      </p>
                    </Link>
                    <GateDots steps={gateSteps(d, hasProfile)} />
                    {ok && !sample ? (
                      <form action={approveDraft}>
                        <input type="hidden" name="id" value={d.id} />
                        <SubmitButton className={`${btn.primary} px-3 py-1.5 text-xs`} pendingText="…">
                          Approve
                        </SubmitButton>
                      </form>
                    ) : (
                      <Link href={`/dashboard/drafts/${d.id}`} className={`${ok ? btn.primary : btn.secondary} px-3 py-1.5 text-xs`}>
                        {ok ? "Review" : "Fix"}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          <Card
            title="This week"
            actions={
              <Link href="/dashboard/calendar" className="inline-flex items-center gap-1 text-xs font-semibold text-accent-ink hover:underline">
                <CalendarDays aria-hidden className="h-3.5 w-3.5" /> Open calendar to drag
              </Link>
            }
          >
            <ol className="-my-1 divide-y divide-line">
              {week.map((day) => {
                const list = scheduled.filter((x) => dayKey(x.scheduled_for, tz) === day);
                return (
                  <li key={day} className="flex items-start gap-3 py-2">
                    <span className={cx("w-16 shrink-0 pt-1 text-xs font-semibold uppercase", day === today ? "text-accent-ink" : "text-muted")}>
                      {new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`))} {Number(day.slice(8))}
                      {day === today && <span className="block text-[10px] normal-case">Today</span>}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      {list.length === 0 ? (
                        <span className="block rounded-lg border border-dashed border-line px-2 py-1 text-xs text-muted">Free</span>
                      ) : (
                        list.map((x) => (
                          <Link key={x.id} href={`/dashboard/drafts/${x.id}`} className="flex items-center gap-2 rounded-lg border border-line bg-card px-2 py-1 text-xs shadow-card transition hover:border-accent">
                            <span className="font-semibold tabular-nums text-ink">{formatInTz(x.scheduled_for, tz, { hour: "2-digit", minute: "2-digit", dateStyle: undefined, timeStyle: undefined })}</span>
                            <span className="truncate text-ink-2">{x.hook}</span>
                          </Link>
                        ))
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>

          {s.mode === "live" && setupLeft > 0 ? (
            <Card title="Finish setting up" description={`${5 - setupLeft} of 5 done`}>
              <Meter value={5 - setupLeft} max={5} tone="proof" />
              <ul className="mt-3 space-y-2">
                {steps.map((st) => (
                  <li key={st.label} className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex items-center gap-2.5">
                      <span className={cx("grid h-5 w-5 place-items-center rounded-full", st.done ? "animate-pop bg-proof-strong text-on-proof" : "ring-1 ring-line-strong")} aria-hidden>
                        {st.done && <Check className="h-3 w-3" strokeWidth={3} />}
                      </span>
                      <span className={st.done ? "text-muted line-through" : "text-ink"}>{st.label}</span>
                    </span>
                    {!st.done && (
                      <Link href={st.href} className="text-xs font-semibold text-accent-ink hover:underline">
                        Start
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <Card
              title={`${plan.label} plan`}
              actions={
                <Link href="/dashboard/settings#billing" className="text-xs font-semibold text-accent-ink hover:underline">
                  Manage
                </Link>
              }
            >
              <div className="space-y-3">
                <Meter value={usage.draftsThisWeek} max={plan.draftsPerWeek} label={<><span>Drafts this week</span><span>{usage.draftsThisWeek}{plan.draftsPerWeek !== null ? ` / ${plan.draftsPerWeek}` : ""}</span></>} />
                <Meter value={usage.researchThisWeek ?? 0} max={plan.researchPerWeek} label={<><span>Research runs this week</span><span>{usage.researchThisWeek ?? 0}{plan.researchPerWeek !== null ? ` / ${plan.researchPerWeek}` : ""}</span></>} />
                <Meter value={usage.llmCallsThisWeek} max={plan.llmCallsPerWeek} label={<><span>AI calls this week</span><span>{usage.llmCallsThisWeek}{plan.llmCallsPerWeek !== null ? ` / ${plan.llmCallsPerWeek}` : ""}</span></>} />
              </div>
            </Card>
          )}
        </div>
      </div>
      {sample && <p className="mt-4 text-xs text-muted">Preview: the drafts, schedule and stats on this page are sample data.</p>}
    </>
  );
}
