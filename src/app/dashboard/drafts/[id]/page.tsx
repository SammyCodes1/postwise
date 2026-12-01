import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyAndOpenLinkedIn, SubmitButton } from "@/components/client";
import { DraftStatusBadge, FactCheckBadge, ProfileCheckBadge } from "@/components/draft-badges";
import { Badge, btn, Card, Field, FlashMessages, input, Notice, PageHeader } from "@/components/ui";
import { verdictColor } from "@/lib/factcheck/gate";
import { buildPlainText } from "@/lib/linkedin/text";
import { flash } from "@/lib/page";
import { planOf, type PlanId } from "@/lib/plans";
import { canApprove as approvalGate, hasProfileContent } from "@/lib/profile";
import { SAMPLE_IDS, sampleDraft, type DraftResearch } from "@/lib/sample";
import { getLinkedInProfile } from "@/lib/services/profile";
import { latestSnapshot } from "@/lib/reports";
import { suggestSlots } from "@/lib/schedule";
import { getAppSession } from "@/lib/session";
import { formatInTz, nowMs, toWallClockInput } from "@/lib/time";
import type { Claim, Draft } from "@/lib/types";
import {
  approveDraft,
  attachImage,
  deleteDraft,
  markPostedAction,
  publishNowAction,
  recheckDraft,
  rejectDraft,
  removeImage,
  restoreDraft,
  saveDraft,
  scheduleDraft,
  unapproveDraft,
  unscheduleDraft,
} from "../actions";

export const metadata = { title: "Review draft" };

const verdictText: Record<Claim["verdict"], string> = { supported: "Supported", unsupported: "Needs proof", contradicted: "Contradicted", opinion: "Opinion / general" };
const colorClass = { green: "border-emerald-200 bg-emerald-50", amber: "border-amber-200 bg-amber-50", red: "border-rose-200 bg-rose-50", gray: "border-slate-200 bg-slate-50" };

export default async function DraftPage({ params, searchParams }: PageProps<"/dashboard/drafts/[id]">) {
  const { id } = await params;
  const f = flash(await searchParams);
  const s = await getAppSession();
  if (s.mode === "preview") {
    const { draft, claims, research } = sampleDraft(id);
    return <DraftView f={f} d={draft} claims={claims} research={research} tz="Africa/Lagos" planKey="free" connected={false} paused={false} imageUrl={null} slots={suggestSlots([], "Africa/Lagos")} hasProfile preview />;
  }
  const { data } = await s.supabase.from("drafts").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const d = data as Draft;
  const [{ data: claimRows }, { data: conn }, { data: perfRows }, liProfile] = await Promise.all([
    s.supabase.from("claims").select("*").eq("draft_id", id).order("created_at"),
    s.supabase.from("linkedin_connections").select("status").eq("user_id", s.user.id).eq("app", "share").maybeSingle(),
    s.supabase.from("publications").select("published_at, stats_snapshots(checkpoint, impressions)").eq("user_id", s.user.id).is("error", null).limit(100),
    getLinkedInProfile(s.supabase, s.user.id),
  ]);
  let research: DraftResearch | null = null;
  if (d.research_source_id) {
    const [{ data: src }, { data: rf }] = await Promise.all([
      s.supabase.from("sources").select("title, created_at").eq("id", d.research_source_id).maybeSingle(),
      s.supabase.from("source_facts").select("id, fact_text, source_url, source_title, evidence_excerpt").eq("source_id", d.research_source_id).order("created_at"),
    ]);
    if (src) research = { topic: d.topic_text ?? String(src.title).replace(/^Research: /, ""), createdAt: src.created_at, facts: (rf ?? []) as DraftResearch["facts"] };
  }
  const tz = s.profile.timezone;
  const imageUrl = d.media_path ? ((await s.supabase.storage.from("media").createSignedUrl(d.media_path, 600)).data?.signedUrl ?? null) : null;
  type PerfRow = { published_at: string; stats_snapshots: { checkpoint: string; impressions: number | null }[] };
  const perf = ((perfRows ?? []) as PerfRow[])
    .map((p) => ({ publishedAt: new Date(p.published_at), impressions: latestSnapshot(p.stats_snapshots ?? [])?.impressions ?? -1 }))
    .filter((p) => p.impressions >= 0);
  return (
    <DraftView
      f={f}
      d={d}
      claims={(claimRows ?? []) as Claim[]}
      research={research}
      tz={tz}
      planKey={s.profile.plan}
      connected={conn?.status === "active"}
      paused={s.profile.paused}
      imageUrl={imageUrl}
      slots={suggestSlots(perf, tz)}
      hasProfile={hasProfileContent(liProfile)}
    />
  );
}

function DraftView({
  f,
  d,
  claims,
  research = null,
  tz,
  planKey,
  connected,
  paused,
  imageUrl,
  slots,
  hasProfile,
  preview = false,
}: {
  f: { ok?: string; error?: string };
  d: Draft;
  claims: Claim[];
  research?: DraftResearch | null;
  tz: string;
  planKey: PlanId;
  connected: boolean;
  paused: boolean;
  imageUrl: string | null;
  slots: ReturnType<typeof suggestSlots>;
  hasProfile: boolean;
  preview?: boolean;
}) {
  const plan = planOf(planKey);
  const tomorrow = new Date(nowMs() + 86_400_000);
  const plain = buildPlainText(d);
  const editable = d.status !== "published";
  const gate = approvalGate(d, hasProfile);
  const canApprove = gate.ok;
  const isApproved = d.status === "approved" || d.status === "scheduled";

  return (
    <>
      <PageHeader
        title="Review draft"
        description={d.topic_text ?? undefined}
        actions={
          <div className="flex items-center gap-2">
            <DraftStatusBadge draft={d} />
            <FactCheckBadge status={d.factcheck_status} />
            <ProfileCheckBadge check={d.profile_check} reason={d.profile_check_reason} />
            <Link href="/dashboard/drafts" className={btn.ghost}>
              ← All drafts
            </Link>
          </div>
        }
      />
      <FlashMessages {...f} />
      {preview && (
        <div className="mb-4">
          <Notice kind="warning">
            Preview mode: this is a sample draft checked against a sample profile. Other samples:{" "}
            {SAMPLE_IDS.map((sid, i) => (
              <span key={sid}>
                {i > 0 && " · "}
                <Link href={`/dashboard/drafts/${sid}`} className="underline">
                  {sid}
                </Link>
              </span>
            ))}
          </Notice>
        </div>
      )}
      {d.last_error && (
        <div className="mb-4">
          <Notice kind="warning">{d.last_error}</Notice>
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-5">
        <div className="space-y-4 xl:col-span-3">
          <Card title="Post">
            <form action={saveDraft} className="space-y-3">
              <input type="hidden" name="id" value={d.id} />
              <Field label="Hook">
                <textarea name="hook" rows={2} className={input} defaultValue={d.hook} disabled={!editable} />
              </Field>
              <Field label="Body" hint={`${plain.length} / 3,000 characters`}>
                <textarea name="body" rows={12} className={input} defaultValue={d.body} disabled={!editable} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Hashtags" hint="Comma-separated, without #">
                  <input name="hashtags" className={input} defaultValue={d.hashtags.join(", ")} disabled={!editable} />
                </Field>
                <Field label="Article link (optional)">
                  <input name="article_url" className={input} defaultValue={d.article_url ?? ""} placeholder="https://…" disabled={!editable} />
                </Field>
              </div>
              {editable && (
                <div className="flex flex-wrap gap-2">
                  <SubmitButton className={btn.primary} pendingText="Saving and checking…">
                    Save and re-check
                  </SubmitButton>
                  {isApproved && <p className="self-center text-xs text-amber-700">Saving changes removes the approval.</p>}
                </div>
              )}
            </form>
            {editable && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                {imageUrl ? (
                  <div className="flex items-start gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageUrl} alt="Attached" className="h-24 w-24 rounded-lg object-cover" />
                    <form action={removeImage}>
                      <input type="hidden" name="id" value={d.id} />
                      <SubmitButton className={btn.ghost}>Remove image</SubmitButton>
                    </form>
                  </div>
                ) : (
                  <form action={attachImage} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={d.id} />
                    <input type="file" name="image" accept="image/jpeg,image/png,image/gif" className="text-sm" />
                    <SubmitButton className={btn.secondary}>Attach image</SubmitButton>
                    {!plan.images && <span className="text-xs text-slate-500">Paid plans</span>}
                  </form>
                )}
              </div>
            )}
          </Card>

          <Card title="Publish" description="Nothing goes out without your Approve click. Scheduled posts go out at the exact time you choose.">
            <div className="space-y-4">
              {!isApproved && d.status !== "published" && (
                <div className="flex flex-wrap items-center gap-2">
                  {canApprove ? (
                    <form action={approveDraft}>
                      <input type="hidden" name="id" value={d.id} />
                      <SubmitButton className={btn.primary}>
                        <span aria-hidden>✓</span> Approve this exact text
                      </SubmitButton>
                    </form>
                  ) : (
                    <button type="button" disabled className={`${btn.primary} cursor-not-allowed opacity-50`}>
                      <span aria-hidden>✓</span> Approve this exact text
                    </button>
                  )}
                  {!canApprove && (
                    <span className="text-sm text-slate-500">
                      {gate.reason ?? "Approve unlocks when the fact-check passes and the draft fits your profile."}{" "}
                      {gate.needsProfile && (
                        <Link href="/dashboard/voice#linkedin-profile" className="text-indigo-600 underline">
                          Import your LinkedIn profile
                        </Link>
                      )}
                    </span>
                  )}
                </div>
              )}
              {isApproved && (
                <>
                  <div className="flex flex-wrap gap-2">
                    {plan.apiPublishing && connected && !paused && d.status === "approved" && (
                      <form action={publishNowAction}>
                        <input type="hidden" name="id" value={d.id} />
                        <SubmitButton className={btn.linkedin} confirm="Publish this post to LinkedIn now?" pendingText="Publishing…">
                          Publish now
                        </SubmitButton>
                      </form>
                    )}
                    <CopyAndOpenLinkedIn text={plain} className={btn.secondary} />
                    <form action={unapproveDraft}>
                      <input type="hidden" name="id" value={d.id} />
                      <SubmitButton className={btn.ghost}>Remove approval</SubmitButton>
                    </form>
                  </div>
                  {d.status === "scheduled" && d.scheduled_for ? (
                    <div className="flex flex-wrap items-center gap-3 rounded-lg bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
                      Scheduled by you for <strong>{formatInTz(d.scheduled_for, tz)}</strong> ({tz})
                      <form action={unscheduleDraft}>
                        <input type="hidden" name="id" value={d.id} />
                        <SubmitButton className={btn.ghost}>Unschedule</SubmitButton>
                      </form>
                    </div>
                  ) : plan.apiPublishing ? (
                    connected ? (
                      <form action={scheduleDraft} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="id" value={d.id} />
                        <Field label={`Pick a time (${tz})`}>
                          <input type="datetime-local" name="when" className={input} defaultValue={toWallClockInput(tomorrow, tz).slice(0, 11) + String(slots[0]?.hour ?? 8).padStart(2, "0") + ":00"} required />
                        </Field>
                        <SubmitButton className={btn.primary}>Schedule</SubmitButton>
                        <p className="w-full text-xs text-slate-500">Suggested from your own stats: {slots.map((sl) => `${String(sl.hour).padStart(2, "0")}:00`).join(", ")}. {slots[0]?.reason}</p>
                      </form>
                    ) : (
                      <p className="text-sm text-slate-500">
                        <Link href="/dashboard/settings#linkedin" className="text-indigo-600 underline">
                          Connect LinkedIn
                        </Link>{" "}
                        to publish or schedule with one tap, or use copy-paste.
                      </p>
                    )
                  ) : (
                    <p className="text-sm text-slate-500">
                      One-tap publishing and scheduling are on paid plans.{" "}
                      <Link href="/dashboard/settings#billing" className="text-indigo-600 underline">
                        Upgrade
                      </Link>
                    </p>
                  )}
                  <form action={markPostedAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
                    <input type="hidden" name="id" value={d.id} />
                    <Field label="Posted it yourself? Paste the post link (optional)">
                      <input name="post_url" className={input} placeholder="https://www.linkedin.com/feed/update/…" />
                    </Field>
                    <SubmitButton className={btn.secondary}>Mark as posted</SubmitButton>
                  </form>
                </>
              )}
              {d.status === "published" && <Notice kind="success">Published. Log its stats in Analytics.</Notice>}
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                {d.status === "rejected" ? (
                  <form action={restoreDraft}>
                    <input type="hidden" name="id" value={d.id} />
                    <SubmitButton className={btn.ghost}>Restore</SubmitButton>
                  </form>
                ) : (
                  d.status !== "published" && (
                    <form action={rejectDraft}>
                      <input type="hidden" name="id" value={d.id} />
                      <SubmitButton className={btn.ghost}>Reject</SubmitButton>
                    </form>
                  )
                )}
                {d.status !== "published" && (
                  <form action={deleteDraft}>
                    <input type="hidden" name="id" value={d.id} />
                    <SubmitButton className={btn.ghost} confirm="Delete this draft?">
                      Delete
                    </SubmitButton>
                  </form>
                )}
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-4 xl:col-span-2">
          <Card
            title="Checks"
            description="Every claim is checked against your sources, and the post is checked against your LinkedIn profile. Approve needs both: fact-check all clear and profile aligned."
            actions={
              editable && (
                <form action={recheckDraft}>
                  <input type="hidden" name="id" value={d.id} />
                  <SubmitButton className={btn.secondary} pendingText="Checking…">
                    Re-check
                  </SubmitButton>
                </form>
              )
            }
          >
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Fact-check</p>
                <FactCheckBadge status={d.factcheck_status} />
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Profile fit</p>
                <ProfileCheckBadge check={d.profile_check} reason={hasProfile ? d.profile_check_reason : "Import your LinkedIn profile to run this check."} showReason />
                {!hasProfile && (
                  <Link href="/dashboard/voice#linkedin-profile" className="mt-1 block text-xs text-indigo-600 underline">
                    Import profile →
                  </Link>
                )}
              </div>
            </div>
            {claims.length === 0 ? (
              <p className="text-sm text-slate-500">No claims checked yet. Save or re-check the draft.</p>
            ) : (
              <ul className="space-y-2">
                {claims.map((c) => {
                  const col = verdictColor(c.verdict);
                  return (
                    <li key={c.id} className={`rounded-lg border p-3 text-sm ${colorClass[col]}`}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-slate-900">{c.claim_text}</p>
                        <Badge color={col}>{verdictText[c.verdict]}</Badge>
                      </div>
                      {c.explanation && <p className="mt-1 text-xs text-slate-600">{c.explanation}</p>}
                      {c.evidence_excerpt && <p className="mt-1 text-xs italic text-slate-500">Evidence: “{c.evidence_excerpt}”</p>}
                      {research?.facts
                        .filter((rf) => c.source_fact_ids.includes(rf.id))
                        .slice(0, 1)
                        .map((rf) => (
                          <a key={rf.id} href={rf.source_url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 inline-block text-xs text-indigo-600 underline">
                            Source: {hostOf(rf.source_url)} [{research.facts.indexOf(rf) + 1}]
                          </a>
                        ))}
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-4 text-xs text-slate-500">
              Missing proof?{" "}
              <Link href="/dashboard/sources" className="text-indigo-600 underline">
                Add a source
              </Link>{" "}
              and re-check.
            </p>
          </Card>
          {research && (
            <Card
              title="Research sources"
              description={`Web findings for "${research.topic}", researched ${formatInTz(research.createdAt, tz)} (${tz}). The fact-check verifies claims against these; they can never prove things about you.`}
            >
              {research.facts.length === 0 ? (
                <p className="text-sm text-slate-500">No findings were saved for this research run.</p>
              ) : (
                <ol className="space-y-3">
                  {research.facts.map((rf, i) => (
                    <li key={rf.id} className="flex gap-3 text-sm">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-medium text-indigo-700">{i + 1}</span>
                      <div className="min-w-0">
                        <p className="text-slate-900">{rf.fact_text}</p>
                        <a href={rf.source_url} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-xs text-indigo-600 underline">
                          {rf.source_title ? `${rf.source_title} · ` : ""}
                          {hostOf(rf.source_url)}
                        </a>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              <p className="mt-3 text-xs text-slate-500">Researched facts aren&apos;t confirmed by you. Open the links before approving.</p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
