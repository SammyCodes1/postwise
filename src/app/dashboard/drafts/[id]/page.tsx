import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyAndOpenLinkedIn, SubmitButton } from "@/components/client";
import { DraftStatusBadge } from "@/components/draft-badges";
import { Badge, btn, Card, Field, FlashMessages, input, Notice, PageHeader } from "@/components/ui";
import { verdictColor } from "@/lib/factcheck/gate";
import { buildPlainText } from "@/lib/linkedin/text";
import { flash } from "@/lib/page";
import { planOf } from "@/lib/plans";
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
    return (
      <>
        <PageHeader title="Review draft" />
        <Notice kind="warning">Preview mode: configure Supabase to create and review drafts.</Notice>
      </>
    );
  }
  const { data } = await s.supabase.from("drafts").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const d = data as Draft;
  const [{ data: claimRows }, { data: conn }, { data: perfRows }] = await Promise.all([
    s.supabase.from("claims").select("*").eq("draft_id", id).order("created_at"),
    s.supabase.from("linkedin_connections").select("status").eq("user_id", s.user.id).eq("app", "share").maybeSingle(),
    s.supabase.from("publications").select("published_at, stats_snapshots(checkpoint, impressions)").eq("user_id", s.user.id).is("error", null).limit(100),
  ]);
  const claims = (claimRows ?? []) as Claim[];
  const tz = s.profile.timezone;
  const plan = planOf(s.profile.plan);
  const connected = conn?.status === "active";
  const imageUrl = d.media_path ? (await s.supabase.storage.from("media").createSignedUrl(d.media_path, 600)).data?.signedUrl : null;
  type PerfRow = { published_at: string; stats_snapshots: { checkpoint: string; impressions: number | null }[] };
  const perf = ((perfRows ?? []) as PerfRow[])
    .map((p) => ({ publishedAt: new Date(p.published_at), impressions: latestSnapshot(p.stats_snapshots ?? [])?.impressions ?? -1 }))
    .filter((p) => p.impressions >= 0);
  const slots = suggestSlots(perf, tz);
  const tomorrow = new Date(nowMs() + 86_400_000);
  const plain = buildPlainText(d);
  const editable = d.status !== "published";
  const canApprove = d.status === "ready" && d.factcheck_status === "pass";
  const isApproved = d.status === "approved" || d.status === "scheduled";

  return (
    <>
      <PageHeader
        title="Review draft"
        description={d.topic_text ?? undefined}
        actions={
          <div className="flex items-center gap-2">
            <DraftStatusBadge draft={d} />
            <Link href="/dashboard/drafts" className={btn.ghost}>
              ← All drafts
            </Link>
          </div>
        }
      />
      <FlashMessages {...f} />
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
                  <SubmitButton className={btn.primary} pendingText="Saving and fact-checking…">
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
                  <form action={approveDraft}>
                    <input type="hidden" name="id" value={d.id} />
                    <SubmitButton className={btn.primary}>
                      <span aria-hidden>✓</span> Approve this exact text
                    </SubmitButton>
                  </form>
                  {!canApprove && <span className="text-sm text-slate-500">Approve unlocks when every claim is green or an opinion.</span>}
                </div>
              )}
              {isApproved && (
                <>
                  <div className="flex flex-wrap gap-2">
                    {plan.apiPublishing && connected && !s.profile.paused && d.status === "approved" && (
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

        <div className="xl:col-span-2">
          <Card
            title="Fact-check"
            description="Every claim is checked against your sources. Red blocks the post; amber needs proof, a rephrase as opinion, or removal."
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
            {d.factcheck_status && (
              <div className="mb-3">
                <Badge color={d.factcheck_status === "pass" ? "green" : d.factcheck_status === "warn" ? "amber" : "red"}>
                  {d.factcheck_status === "pass" ? "All clear" : d.factcheck_status === "warn" ? "Needs proof" : "Blocked"}
                </Badge>
              </div>
            )}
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
        </div>
      </div>
    </>
  );
}
