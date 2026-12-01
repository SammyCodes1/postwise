import Link from "next/link";
import { DraftStatusBadge } from "@/components/draft-badges";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { planOf } from "@/lib/plans";
import { getAppSession } from "@/lib/session";
import { formatInTz, nowMs, tzOffsetMs } from "@/lib/time";
import type { Draft } from "@/lib/types";

export const metadata = { title: "Calendar" };

type Item = { id: string; when: string; hook: string; draft: Pick<Draft, "status" | "factcheck_status">; via?: string };

function dayKey(iso: string, tz: string) {
  const d = new Date(iso);
  return new Date(d.getTime() + tzOffsetMs(d, tz)).toISOString().slice(0, 10);
}

export default async function CalendarPage() {
  const s = await getAppSession();
  const tz = s.mode === "live" ? s.profile.timezone : "Africa/Lagos";
  const now = nowMs();
  const items: Item[] = [];
  if (s.mode === "live") {
    const past = new Date(now - 14 * 86_400_000).toISOString();
    const [sch, pubs] = await Promise.all([
      s.supabase.from("drafts").select("id, hook, body, status, factcheck_status, profile_check, scheduled_for").eq("user_id", s.user.id).eq("status", "scheduled").order("scheduled_for"),
      s.supabase.from("publications").select("id, published_at, published_via, draft_id, drafts(hook, body)").eq("user_id", s.user.id).is("error", null).gte("published_at", past).order("published_at", { ascending: false }),
    ]);
    for (const d of sch.data ?? []) items.push({ id: d.id, when: d.scheduled_for, hook: d.hook || d.body.slice(0, 80), draft: d });
    type P = { id: string; published_at: string; published_via: string; draft_id: string | null; drafts: { hook: string; body: string } | null };
    for (const p of (pubs.data ?? []) as unknown as P[]) {
      items.push({ id: p.draft_id ?? p.id, when: p.published_at, hook: p.drafts?.hook || p.drafts?.body.slice(0, 80) || "(post)", draft: { status: "published", factcheck_status: "pass" }, via: p.published_via });
    }
  }
  const days = new Map<string, Item[]>();
  for (const it of items.sort((a, b) => a.when.localeCompare(b.when))) {
    const k = dayKey(it.when, tz);
    days.set(k, [...(days.get(k) ?? []), it]);
  }
  const cap = s.mode === "live" ? Math.min(s.profile.daily_post_cap, planOf(s.profile.plan).maxDailyPosts) : 1;
  const today = dayKey(new Date(now).toISOString(), tz);

  return (
    <>
      <PageHeader title="Calendar" description={`Your scheduled and recent posts in ${tz}. Daily cap: ${cap} post${cap === 1 ? "" : "s"} via the API. You choose every time.`} />
      {days.size === 0 ? (
        <EmptyState title="Nothing scheduled">
          Approve a draft and pick a time.{" "}
          <Link href="/dashboard/drafts" className="text-indigo-600 underline">
            Go to drafts
          </Link>
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {[...days.entries()].map(([day, list]) => (
            <Card key={day} title={<span>{formatInTz(`${day}T12:00:00Z`, "UTC", { dateStyle: "full", timeStyle: undefined })} {day === today && <span className="text-indigo-600">· Today</span>}</span>}>
              <ul className="divide-y divide-slate-100">
                {list.map((it) => (
                  <li key={it.id + it.when} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="w-16 shrink-0 text-slate-500">{formatInTz(it.when, tz, { dateStyle: undefined, timeStyle: "short" })}</span>
                    <Link href={`/dashboard/drafts/${it.id}`} className="min-w-0 flex-1 truncate text-slate-900 hover:underline">
                      {it.hook}
                    </Link>
                    {it.via && <span className="text-xs text-slate-400">{it.via === "manual" ? "posted by you" : "via API"}</span>}
                    <DraftStatusBadge draft={it.draft} />
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
