import Link from "next/link";
import { Columns3, List, PenLine, Sparkles, Wand2 } from "lucide-react";
import { SubmitButton } from "@/components/client";
import { DraftStatusBadge } from "@/components/draft-badges";
import { GateDots } from "@/components/gate-stepper";
import { ResearchProgress } from "@/components/research-progress";
import { btn, Card, cx, EmptyState, Field, FlashMessages, input, Notice, PageHeader, surface } from "@/components/ui";
import { COLUMNS, draftColumn, gateSteps, type DraftColumn } from "@/lib/editor";
import { configured } from "@/lib/env";
import { flash } from "@/lib/page";
import { canApprove } from "@/lib/profile";
import { sampleList } from "@/lib/sample";
import { getAppSession } from "@/lib/session";
import { formatInTz, nowMs } from "@/lib/time";
import type { Draft, Format, Pillar } from "@/lib/types";
import { approveDraft, createManualDraft, generateAction, generateTopicAction } from "./actions";

export const metadata = { title: "Drafts" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function DraftsPage({ searchParams }: PageProps<"/dashboard/drafts">) {
  const sp = await searchParams;
  const f = flash(sp);
  const topicPrefill = one(sp.topic).slice(0, 200);
  const view = one(sp.view) === "list" ? "list" : "board";
  const pillarFilter = one(sp.pillar);
  const colFilter = one(sp.col) as DraftColumn | "";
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
  } else {
    drafts = sampleList(nowMs());
  }
  const freshNeeded = f.error?.includes("fresh angle");
  const pillarName = new Map(pillars.map((p) => [p.id, p.name]));
  const filtered = drafts.filter((d) => (!pillarFilter || d.pillar_id === pillarFilter) && (!colFilter || draftColumn(d, hasProfile) === colFilter));
  const byCol = new Map<DraftColumn, Draft[]>(COLUMNS.map((c) => [c.key, []]));
  for (const d of filtered) byCol.get(draftColumn(d, hasProfile))!.push(d);
  const boardCols = COLUMNS.filter((c) => c.key !== "rejected" || (byCol.get("rejected")?.length ?? 0) > 0);
  const qs = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(view === "list" ? { view } : {}), ...(pillarFilter ? { pillar: pillarFilter } : {}), ...(colFilter ? { col: colFilter } : {}), ...patch });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    const str = p.toString();
    return `/dashboard/drafts${str ? `?${str}` : ""}`;
  };
  const preview = s.mode === "preview";

  const DraftCard = ({ d, compact = false }: { d: Draft; compact?: boolean }) => {
    const ok = canApprove(d, hasProfile).ok;
    return (
      <div className={cx(surface, "lift group relative p-3.5", compact && "flex flex-wrap items-center gap-3")}>
        <Link href={`/dashboard/drafts/${d.id}`} className={cx("block min-w-0", compact && "flex-1")}>
          <span className="absolute inset-0 rounded-[14px]" aria-hidden />
          <p className="line-clamp-2 text-sm font-semibold leading-snug text-ink group-hover:underline">{d.hook || d.body.slice(0, 90) || "(empty)"}</p>
          <p className="mt-1 truncate text-xs text-muted">
            {d.research_source_id ? "Topic research · " : ""}
            {d.pillar_id && pillarName.get(d.pillar_id) ? `${pillarName.get(d.pillar_id)} · ` : ""}
            {d.topic_text}
          </p>
        </Link>
        <div className={cx("relative mt-3 flex items-center justify-between gap-2", compact && "mt-0")}>
          {["approved", "scheduled", "published", "rejected"].includes(d.status) ? (
            <span className="flex items-center gap-2 text-xs text-muted">
              <DraftStatusBadge draft={d} />
              {d.scheduled_for && formatInTz(d.scheduled_for, tz, { weekday: "short", hour: "2-digit", minute: "2-digit", dateStyle: undefined, timeStyle: undefined })}
            </span>
          ) : (
            <GateDots steps={gateSteps(d, hasProfile)} />
          )}
          {ok && !preview && (
            <form action={approveDraft}>
              <input type="hidden" name="id" value={d.id} />
              <SubmitButton className={`${btn.primary} px-2.5 py-1 text-xs`} pendingText="…">
                Approve
              </SubmitButton>
            </form>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <PageHeader title="Drafts" description="Every draft goes through the profile check and the fact-check. You approve what goes out." />
      <FlashMessages {...f} />
      {!hasProfile && (
        <div className="mb-4">
          <Notice kind="warning">
            Drafts can&apos;t be approved until you import your LinkedIn profile.{" "}
            <Link href="/dashboard/voice#linkedin-profile" className="font-semibold underline">
              Import it now
            </Link>
          </Notice>
        </div>
      )}

      <div className="stagger grid gap-4 lg:grid-cols-3">
        <div id="topic" className="scroll-mt-24 lg:col-span-3">
          <Card
            icon={<Sparkles />}
            title="Draft from a topic"
            description="Name one specific topic. Postwise researches it on the web, keeps only findings with a source link, and writes 2 variants about that topic in your voice."
          >
            {!configured.ai() && (
              <div className="mb-3">
                <Notice kind="warning">
                  Topic research needs OPENAI_API_KEY (web search). Without it Postwise won&apos;t research or invent facts.{" "}
                  {preview && (
                    <Link href="/dashboard/drafts/sample-researched" className="font-semibold underline">
                      See a sample researched draft
                    </Link>
                  )}
                </Notice>
              </div>
            )}
            <form action={generateTopicAction} className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
              <label className="min-w-0 flex-1">
                <span className="sr-only">Topic</span>
                <input name="topic" className={cx(input, "py-2.5 text-[15px]")} defaultValue={topicPrefill} required minLength={4} maxLength={200} placeholder="e.g. What PostgreSQL 18's asynchronous I/O means for backend developers" />
                <span className="mt-1.5 block text-xs text-muted">A release, a trend, a tool or a question your audience asks. Uses 1 research run; findings are saved under Sources and never marked as confirmed by you.</span>
              </label>
              <SubmitButton className={`${btn.primary} py-2.5`} pendingText="Researching…">
                <Sparkles aria-hidden className="h-4 w-4" /> Research and draft
              </SubmitButton>
              <ResearchProgress />
            </form>
          </Card>
        </div>
        <Card icon={<Wand2 />} title="Get today's idea" description="A pillar and format picked with your rotation rules, then 2 variants in your voice." className="lg:col-span-1">
          {!configured.ai() && <p className="mb-3 text-xs text-warn">AI drafting needs OPENAI_API_KEY. You can still write your own.</p>}
          <form action={generateAction} className="space-y-3">
            <Field label={freshNeeded ? "Your fresh angle (required)" : "Fresh angle (optional)"} hint="A recent win, a mistake, a question your audience asked…">
              <input name="fresh_angle" className={input} required={freshNeeded} placeholder="What I learned migrating our API to Postgres" />
            </Field>
            <SubmitButton className={btn.ink} pendingText="Writing 2 variants and checking…">
              Draft 2 variants
            </SubmitButton>
          </form>
        </Card>
        <div id="write" className="scroll-mt-24 lg:col-span-2">
          <Card icon={<PenLine />} title="Write your own" description="Your words, our fact-check and scheduling.">
            <form action={createManualDraft} className="grid gap-3 sm:grid-cols-2">
              <input name="hook" className={cx(input, "sm:col-span-2")} placeholder="Hook (first line)" aria-label="Hook" />
              <textarea name="body" rows={3} className={cx(input, "sm:col-span-2")} placeholder="Body" required aria-label="Body" />
              <select name="pillar_id" className={input} defaultValue="" aria-label="Pillar">
                <option value="">Pillar (optional)</option>
                {pillars.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select name="format_id" className={input} defaultValue="" aria-label="Format">
                <option value="">Format (optional)</option>
                {formats.map((fm) => (
                  <option key={fm.id} value={fm.id}>
                    {fm.label}
                  </option>
                ))}
              </select>
              <div>
                <SubmitButton className={btn.secondary}>Create and fact-check</SubmitButton>
              </div>
            </form>
          </Card>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-display text-xl font-semibold">Your drafts</h2>
        <nav aria-label="Filter by status" className="flex flex-wrap gap-1">
          <Link href={qs({ col: "" })} aria-current={!colFilter ? "page" : undefined} className={cx("rounded-full px-3 py-1 text-xs font-semibold", !colFilter ? "bg-ink text-paper" : "bg-card text-ink-2 ring-1 ring-line hover:text-ink")}>
            All {drafts.length}
          </Link>
          {COLUMNS.map((c) => {
            const n = drafts.filter((d) => draftColumn(d, hasProfile) === c.key).length;
            if (!n && c.key === "rejected") return null;
            return (
              <Link key={c.key} href={qs({ col: c.key })} aria-current={colFilter === c.key ? "page" : undefined} className={cx("rounded-full px-3 py-1 text-xs font-semibold", colFilter === c.key ? "bg-ink text-paper" : "bg-card text-ink-2 ring-1 ring-line hover:text-ink")}>
                {c.title} {n}
              </Link>
            );
          })}
        </nav>
        {pillars.length > 0 && (
          <nav aria-label="Filter by pillar" className="flex flex-wrap gap-1">
            {pillars.map((p) => (
              <Link key={p.id} href={qs({ pillar: pillarFilter === p.id ? "" : p.id })} aria-current={pillarFilter === p.id ? "page" : undefined} className={cx("rounded-full px-3 py-1 text-xs font-semibold", pillarFilter === p.id ? "bg-accent-soft text-accent-ink ring-1 ring-accent/30" : "bg-card text-muted ring-1 ring-line hover:text-ink")}>
                #{p.name}
              </Link>
            ))}
          </nav>
        )}
        <nav aria-label="Layout" className="inline-flex gap-0.5 rounded-[10px] border border-line bg-card p-0.5">
          <Link href={qs({ view: "" })} aria-label="Board" aria-current={view === "board" ? "page" : undefined} className={cx("rounded-[7px] p-1.5", view === "board" ? "bg-accent-soft text-accent-ink" : "text-muted hover:text-ink")}>
            <Columns3 aria-hidden className="h-4 w-4" />
          </Link>
          <Link href={qs({ view: "list" })} aria-label="List" aria-current={view === "list" ? "page" : undefined} className={cx("rounded-[7px] p-1.5", view === "list" ? "bg-accent-soft text-accent-ink" : "text-muted hover:text-ink")}>
            <List aria-hidden className="h-4 w-4" />
          </Link>
        </nav>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-4">
          <EmptyState title={drafts.length ? "No drafts match these filters" : "No drafts yet"} action={drafts.length ? <Link href="/dashboard/drafts" className="text-sm font-semibold text-accent-ink hover:underline">Clear filters</Link> : undefined}>
            {drafts.length ? null : "Research a topic above, get today's idea, or write your own."}
          </EmptyState>
        </div>
      ) : view === "board" ? (
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {boardCols
            .filter((c) => !colFilter || c.key === colFilter)
            .map((c) => {
              const list = byCol.get(c.key) ?? [];
              return (
                <section key={c.key} aria-labelledby={`col-${c.key}`} className="rounded-[16px] bg-paper-2/70 p-2.5 ring-1 ring-line">
                  <div className="mb-2 flex items-baseline justify-between px-1">
                    <h3 id={`col-${c.key}`} className="text-sm font-semibold text-ink">
                      {c.title} <span className="ml-1 text-muted">{list.length}</span>
                    </h3>
                    <span className="text-[11px] text-muted">{c.hint}</span>
                  </div>
                  {list.length === 0 ? <p className="rounded-xl border border-dashed border-line-strong px-3 py-6 text-center text-xs text-muted">Nothing here</p> : <div className="stagger space-y-2">{list.map((d) => <DraftCard key={d.id} d={d} />)}</div>}
                </section>
              );
            })}
        </div>
      ) : (
        <div className="stagger mt-4 space-y-2">
          {filtered.map((d) => (
            <DraftCard key={d.id} d={d} compact />
          ))}
        </div>
      )}
      {preview && <p className="mt-4 text-xs text-muted">Preview: these are sample drafts. Nothing is saved.</p>}
    </>
  );
}
