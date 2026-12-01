import Link from "next/link";
import { SubmitButton } from "@/components/client";
import { DraftStatusBadge } from "@/components/draft-badges";
import { ResearchProgress } from "@/components/research-progress";
import { btn, Card, EmptyState, Field, FlashMessages, input, Notice, PageHeader } from "@/components/ui";
import { configured } from "@/lib/env";
import { flash } from "@/lib/page";
import { getAppSession } from "@/lib/session";
import { formatInTz } from "@/lib/time";
import type { Draft, Format, Pillar } from "@/lib/types";
import { createManualDraft, generateAction, generateTopicAction } from "./actions";

export const metadata = { title: "Drafts" };

const GROUPS: { title: string; statuses: Draft["status"][] }[] = [
  { title: "Needs your review", statuses: ["drafted", "needs_proof", "ready", "idea", "failed"] },
  { title: "Approved & scheduled", statuses: ["approved", "scheduled"] },
  { title: "Published", statuses: ["published"] },
  { title: "Rejected", statuses: ["rejected"] },
];

export default async function DraftsPage({ searchParams }: PageProps<"/dashboard/drafts">) {
  const sp = await searchParams;
  const f = flash(sp);
  const topicPrefill = typeof sp.topic === "string" ? sp.topic.slice(0, 200) : "";
  const s = await getAppSession();
  let drafts: Draft[] = [];
  let pillars: Pillar[] = [];
  let formats: Format[] = [];
  let hasProfile = true;
  const tz = s.mode === "live" ? s.profile.timezone : "Africa/Lagos";
  if (s.mode === "live") {
    const [d, p, fm, li] = await Promise.all([
      s.supabase.from("drafts").select("*").eq("user_id", s.user.id).order("created_at", { ascending: false }).limit(200),
      s.supabase.from("pillars").select("*").eq("user_id", s.user.id).eq("active", true),
      s.supabase.from("formats").select("*").order("key"),
      s.supabase.from("linkedin_profiles").select("user_id", { count: "exact", head: true }).eq("user_id", s.user.id),
    ]);
    hasProfile = (li.count ?? 0) > 0;
    drafts = (d.data ?? []) as Draft[];
    pillars = (p.data ?? []) as Pillar[];
    formats = (fm.data ?? []) as Format[];
  }
  const freshNeeded = f.error?.includes("fresh angle");

  return (
    <>
      <PageHeader title="Drafts" description="Daily ideas rotate across your pillars and formats (no repeats within 14 days). Every claim is fact-checked; you approve what goes out." />
      <FlashMessages {...f} />
      {!hasProfile && (
        <div className="mb-4">
          <Notice kind="warning">
            Drafts can&apos;t be approved until you import your LinkedIn profile. Every draft is checked for fit with it.{" "}
            <Link href="/dashboard/voice#linkedin-profile" className="underline">
              Import it now
            </Link>
          </Notice>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <div id="topic" className="scroll-mt-20 lg:col-span-2">
          <Card
            title="Draft from a topic"
            description="Name one specific topic. Postwise researches it on the web, saves the findings with their links, and writes 2 variants about that topic only, in your voice. Every draft still goes through the profile check and the fact-check before you can approve it."
          >
            {!configured.ai() && (
              <div className="mb-3">
                <Notice kind="warning">
                  Topic research needs OPENAI_API_KEY (web search). Without it Postwise won&apos;t research or invent facts.{" "}
                  {s.mode === "preview" && (
                    <Link href="/dashboard/drafts/sample-researched" className="underline">
                      See a sample researched draft
                    </Link>
                  )}
                </Notice>
              </div>
            )}
            <form action={generateTopicAction} className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
              <div className="flex-1">
                <Field label="Topic" hint="Be specific, e.g. a release, a trend, a tool or a question your audience asks.">
                  <input name="topic" className={input} defaultValue={topicPrefill} required minLength={4} maxLength={200} placeholder="What PostgreSQL 18's asynchronous I/O means for backend developers" />
                </Field>
              </div>
              <SubmitButton className={`${btn.primary} sm:mb-6`} pendingText="Researching and drafting…">
                Research and draft
              </SubmitButton>
              <ResearchProgress />
            </form>
            <p className="text-xs text-muted">Uses 1 research run from your weekly allowance. Findings are saved under Sources as &quot;Research&quot; and are never marked as confirmed by you.</p>
          </Card>
        </div>
        <Card title="Get today's idea" description="Postwise picks a pillar, format and topic with the rotation rules, then writes 2 variants in your voice.">
          {!configured.ai() && (
            <div className="mb-3">
              <Notice kind="warning">AI drafting needs OPENAI_API_KEY. You can still write drafts yourself and run the offline fact-check.</Notice>
            </div>
          )}
          <form action={generateAction} className="space-y-3">
            <Field label={freshNeeded ? "Your fresh angle (required)" : "Fresh angle (optional)"} hint="A recent win, a mistake, a question your audience asked…">
              <input name="fresh_angle" className={input} required={freshNeeded} placeholder="What I learned migrating our API to Postgres" />
            </Field>
            <SubmitButton className={btn.primary} pendingText="Writing 2 variants and fact-checking…">
              Draft 2 variants
            </SubmitButton>
          </form>
        </Card>
        <Card title="Write your own" description="Your words, our fact-check and scheduling.">
          <form action={createManualDraft} className="space-y-3">
            <input name="hook" className={input} placeholder="Hook (first line)" />
            <textarea name="body" rows={4} className={input} placeholder="Body" required />
            <div className="grid gap-3 sm:grid-cols-2">
              <select name="pillar_id" className={input} defaultValue="">
                <option value="">Pillar (optional)</option>
                {pillars.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select name="format_id" className={input} defaultValue="">
                <option value="">Format (optional)</option>
                {formats.map((fm) => (
                  <option key={fm.id} value={fm.id}>
                    {fm.label}
                  </option>
                ))}
              </select>
            </div>
            <SubmitButton className={btn.secondary}>Create and fact-check</SubmitButton>
          </form>
        </Card>
      </div>

      <div className="mt-6 space-y-6">
        {GROUPS.map((g) => {
          const items = drafts.filter((d) => g.statuses.includes(d.status));
          if (g.title === "Rejected" && items.length === 0) return null;
          return (
            <section key={g.title}>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
                {g.title} ({items.length})
              </h2>
              {items.length === 0 ? (
                <EmptyState title="Nothing here yet" />
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line bg-card">
                  {items.map((d) => (
                    <li key={d.id}>
                      <Link href={`/dashboard/drafts/${d.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-paper-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-ink">{d.hook || d.body.slice(0, 80) || "(empty)"}</p>
                          <p className="truncate text-xs text-muted">{d.topic_text ?? ""}</p>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted">
                          {d.scheduled_for && <span>{formatInTz(d.scheduled_for, tz)}</span>}
                          <DraftStatusBadge draft={d} />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
