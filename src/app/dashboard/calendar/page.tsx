import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { CalendarBoard } from "@/components/calendar-board";
import { cx, EmptyState, PageHeader } from "@/components/ui";
import { dayKey, gridDays, type CalItem } from "@/lib/calendar";
import { planOf } from "@/lib/plans";
import { sampleList } from "@/lib/sample";
import { suggestSlots } from "@/lib/schedule";
import { getAppSession } from "@/lib/session";
import { nowMs } from "@/lib/time";

export const metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: PageProps<"/dashboard/calendar">) {
  const sp = await searchParams;
  const view = sp.view === "month" ? "month" : "week";
  const s = await getAppSession();
  const tz = s.mode === "live" ? s.profile.timezone : "Africa/Lagos";
  const now = nowMs();
  const items: CalItem[] = [];
  let approved: { id: string; hook: string }[] = [];
  if (s.mode === "live") {
    const past = new Date(now - 45 * 86_400_000).toISOString();
    const [sch, pubs, appr] = await Promise.all([
      s.supabase.from("drafts").select("id, hook, body, scheduled_for").eq("user_id", s.user.id).eq("status", "scheduled").order("scheduled_for"),
      s.supabase.from("publications").select("id, published_at, published_via, draft_id, drafts(hook, body)").eq("user_id", s.user.id).is("error", null).gte("published_at", past).order("published_at", { ascending: false }),
      s.supabase.from("drafts").select("id, hook, body").eq("user_id", s.user.id).eq("status", "approved").order("approved_at", { ascending: false }).limit(12),
    ]);
    for (const d of sch.data ?? []) items.push({ id: d.id, when: d.scheduled_for, hook: d.hook || d.body.slice(0, 80), kind: "scheduled" });
    type P = { id: string; published_at: string; published_via: string; draft_id: string | null; drafts: { hook: string; body: string } | null };
    for (const p of (pubs.data ?? []) as unknown as P[]) {
      items.push({ id: p.draft_id ?? p.id, when: p.published_at, hook: p.drafts?.hook || p.drafts?.body.slice(0, 80) || "(post)", kind: "published", via: p.published_via });
    }
    approved = (appr.data ?? []).map((d) => ({ id: d.id, hook: d.hook || d.body.slice(0, 80) }));
  } else {
    for (const d of sampleList(now).filter((x) => x.status === "scheduled")) items.push({ id: d.id, when: d.scheduled_for!, hook: d.hook, kind: "scheduled" });
  }
  const cap = s.mode === "live" ? Math.min(s.profile.daily_post_cap, planOf(s.profile.plan).maxDailyPosts) : 1;
  const today = dayKey(new Date(now), tz);
  const days = gridDays(new Date(now), tz, view);
  const later = items.filter((it) => dayKey(it.when, tz) > days[days.length - 1]).length;

  return (
    <>
      <PageHeader
        eyebrow={`${tz} · daily cap ${cap}`}
        title="Calendar"
        description="Drag an approved post to another day, then confirm the time. Nothing is approved or posted from here."
        actions={
          <nav aria-label="Calendar view" className="inline-flex gap-0.5 rounded-[11px] border border-line bg-card p-1 text-sm">
            {(["week", "month"] as const).map((v) => (
              <Link
                key={v}
                href={`/dashboard/calendar${v === "month" ? "?view=month" : ""}`}
                aria-current={view === v ? "page" : undefined}
                className={cx("rounded-lg px-3 py-1.5 font-semibold capitalize", view === v ? "bg-accent-soft text-accent-ink" : "text-muted hover:text-ink")}
              >
                {v === "week" ? "2 weeks" : "Month"}
              </Link>
            ))}
          </nav>
        }
      />
      {items.length === 0 && approved.length === 0 ? (
        <EmptyState
          icon={<CalendarDays />}
          title="Nothing scheduled yet"
          action={
            <Link href="/dashboard/drafts" className="text-sm font-semibold text-accent-ink hover:underline">
              Go to drafts →
            </Link>
          }
        >
          Approve a draft, then drag it here or pick a time on the draft page.
        </EmptyState>
      ) : null}
      <div className="animate-rise">
        <CalendarBoard days={days} items={items} approved={approved} today={today} tz={tz} cap={cap} view={view} preview={s.mode === "preview"} defaultHour={suggestSlots([], tz)[0]?.hour ?? 8} />
      </div>
      {later > 0 && <p className="mt-3 text-xs text-muted">{later} more scheduled after this range.</p>}
    </>
  );
}
