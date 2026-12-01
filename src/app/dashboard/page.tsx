import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, ButtonLink, Card, FlashMessages, PageHeader } from "@/components/ui";
import { planOf } from "@/lib/plans";
import { getAppSession } from "@/lib/session";
import { flash } from "@/lib/page";
import { formatInTz, nowMs } from "@/lib/time";
import { getUsage } from "@/lib/usage";

export const metadata = { title: "Overview" };

export default async function Overview({ searchParams }: PageProps<"/dashboard">) {
  const f = flash(await searchParams);
  const s = await getAppSession();
  if (s.mode === "live" && !s.profile.consented_at) redirect("/dashboard/onboarding");

  let checklist = { profile: false, voice: false, pillars: false, sources: false, linkedin: false };
  let counts = { review: 0, scheduled: 0, published7d: 0 };
  let next = null as { hook: string; scheduled_for: string } | null;
  let usage = { draftsThisWeek: 0, sources: 0, copilotThisMonth: 0, llmCallsThisWeek: 0, publishedToday: 0 };
  const tz = s.mode === "live" ? s.profile.timezone : "Africa/Lagos";
  const plan = planOf(s.mode === "live" ? s.profile.plan : "free");

  if (s.mode === "live") {
    const db = s.supabase;
    const uid = s.user.id;
    const since = new Date(nowMs() - 7 * 86_400_000).toISOString();
    const head = { count: "exact" as const, head: true };
    const [liProfile, voice, pillars, sources, conn, review, scheduled, published, nextRow, u] = await Promise.all([
      db.from("linkedin_profiles").select("user_id", head).eq("user_id", uid),
      db.from("voice_profiles").select("id", head).eq("user_id", uid),
      db.from("pillars").select("id", head).eq("user_id", uid),
      db.from("sources").select("id", head).eq("user_id", uid),
      db.from("linkedin_connections").select("id", head).eq("user_id", uid).eq("status", "active"),
      db.from("drafts").select("id", head).eq("user_id", uid).in("status", ["drafted", "needs_proof", "ready"]),
      db.from("drafts").select("id", head).eq("user_id", uid).eq("status", "scheduled"),
      db.from("publications").select("id", head).eq("user_id", uid).is("error", null).gte("published_at", since),
      db.from("drafts").select("hook, scheduled_for").eq("user_id", uid).eq("status", "scheduled").order("scheduled_for").limit(1).maybeSingle(),
      getUsage(db, s.profile),
    ]);
    checklist = { profile: (liProfile.count ?? 0) > 0, voice: (voice.count ?? 0) > 0, pillars: (pillars.count ?? 0) > 0, sources: (sources.count ?? 0) > 0, linkedin: (conn.count ?? 0) > 0 };
    counts = { review: review.count ?? 0, scheduled: scheduled.count ?? 0, published7d: published.count ?? 0 };
    next = (nextRow.data as { hook: string; scheduled_for: string } | null) ?? null;
    usage = u;
  }

  const steps = [
    { done: checklist.profile, label: "Import your LinkedIn profile (needed to approve drafts)", href: "/dashboard/voice#linkedin-profile" },
    { done: checklist.voice, label: "Teach Postwise your voice", href: "/dashboard/voice" },
    { done: checklist.pillars, label: "Pick 2–4 content pillars", href: "/dashboard/voice#pillars" },
    { done: checklist.sources, label: "Add a source (GitHub, resume, certs or brag list)", href: "/dashboard/sources" },
    { done: checklist.linkedin, label: "Connect LinkedIn for one-tap publishing (optional)", href: "/dashboard/settings#linkedin" },
  ];

  return (
    <>
      <PageHeader
        title="Overview"
        description="Drafts are written in your voice and checked against your sources. Nothing publishes until you approve it."
        actions={<ButtonLink href="/dashboard/drafts">Go to drafts</ButtonLink>}
      />
      <FlashMessages {...f} />
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Awaiting your review">
          <p className="text-3xl font-semibold">{counts.review}</p>
          <Link href="/dashboard/drafts" className="mt-2 inline-block text-sm text-indigo-600">
            Review drafts →
          </Link>
        </Card>
        <Card title="Scheduled by you">
          <p className="text-3xl font-semibold">{counts.scheduled}</p>
          <p className="mt-2 text-sm text-slate-500">{next ? `Next: ${formatInTz(next.scheduled_for, tz)} (${tz})` : "Nothing scheduled"}</p>
        </Card>
        <Card title="Published (7 days)">
          <p className="text-3xl font-semibold">{counts.published7d}</p>
          <Link href="/dashboard/analytics" className="mt-2 inline-block text-sm text-indigo-600">
            Log stats →
          </Link>
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Getting started">
          <ul className="space-y-3">
            {steps.map((st) => (
              <li key={st.label} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-3 text-sm">
                  <span className={`grid h-5 w-5 place-items-center rounded-full text-xs ${st.done ? "bg-emerald-500 text-white" : "border border-slate-300 text-transparent"}`}>✓</span>
                  {st.label}
                </span>
                {!st.done && (
                  <Link href={st.href} className="text-sm text-indigo-600">
                    Start
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <Card title={`Your plan: ${plan.label}`} actions={<Link href="/dashboard/settings#billing" className="text-sm text-indigo-600">Manage</Link>}>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-slate-500">Drafts this week</dt>
              <dd className="font-medium">
                {usage.draftsThisWeek}
                {plan.draftsPerWeek !== null ? ` / ${plan.draftsPerWeek}` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">AI calls this week</dt>
              <dd className="font-medium">
                {usage.llmCallsThisWeek}
                {plan.llmCallsPerWeek !== null ? ` / ${plan.llmCallsPerWeek}` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Co-pilot this month</dt>
              <dd className="font-medium">
                {usage.copilotThisMonth}
                {plan.copilotPerMonth !== null ? ` / ${plan.copilotPerMonth}` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Published today</dt>
              <dd className="font-medium">
                {usage.publishedToday} {plan.apiPublishing ? `/ ${Math.min(s.mode === "live" ? s.profile.daily_post_cap : 1, plan.maxDailyPosts)}` : <Badge>copy-paste</Badge>}
              </dd>
            </div>
          </dl>
        </Card>
      </div>
    </>
  );
}
