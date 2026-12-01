import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, ExternalLink, Keyboard, RefreshCw, ShieldCheck } from "lucide-react";
import { CopyAndOpenLinkedIn, SubmitButton } from "@/components/client";
import { DraftStatusBadge, ProfileCheckBadge } from "@/components/draft-badges";
import { DraftWorkbench } from "@/components/draft-workbench";
import { DraftShortcuts, SlotPicker } from "@/components/draft-tools";
import { GateStepper } from "@/components/gate-stepper";
import { UndoSubmit } from "@/components/toast";
import { Badge, btn, Card, cx, Eyebrow, FlashMessages, input, Notice, surface } from "@/components/ui";
import { gateSteps } from "@/lib/editor";
import { configured } from "@/lib/env";
import { verdictColor } from "@/lib/factcheck/gate";
import { buildPlainText } from "@/lib/linkedin/text";
import { flash } from "@/lib/page";
import { planOf, type PlanId } from "@/lib/plans";
import { canApprove as approvalGate, hasProfileContent } from "@/lib/profile";
import { SAMPLE_IDS, SAMPLE_PROFILE, sampleDraft, sampleList, sampleScheduled, type DraftResearch } from "@/lib/sample";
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
  quickEditDraft,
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
const borderClass = { green: "border-l-proof-strong", amber: "border-l-warn", red: "border-l-bad", gray: "border-l-info" };
type Nav = { prev: string | null; next: string | null; variants: string[] };
function neighbours(ids: string[], id: string): Pick<Nav, "prev" | "next"> {
  const i = ids.indexOf(id);
  return { prev: i > 0 ? ids[i - 1] : null, next: i >= 0 && i < ids.length - 1 ? ids[i + 1] : null };
}

export default async function DraftPage({ params, searchParams }: PageProps<"/dashboard/drafts/[id]">) {
  const { id } = await params;
  const f = flash(await searchParams);
  const s = await getAppSession();
  if (s.mode === "preview") {
    const sched = sampleScheduled(id, nowMs());
    const { draft, claims, research } = sched ? { draft: sched, claims: [], research: null } : sampleDraft(id);
    const ids = sampleList(nowMs())
      .filter((d) => ["drafted", "needs_proof", "ready"].includes(d.status))
      .map((d) => d.id);
    return (
      <DraftView
        f={f}
        d={draft}
        claims={claims}
        research={research}
        tz="Africa/Lagos"
        planKey="free"
        connected={false}
        paused={false}
        imageUrl={null}
        slots={suggestSlots([], "Africa/Lagos")}
        hasProfile
        preview
        author={{ name: "You", headline: SAMPLE_PROFILE.headline }}
        nav={{ ...neighbours(ids, id), variants: [] }}
      />
    );
  }
  const { data } = await s.supabase.from("drafts").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const d = data as Draft;
  const [{ data: claimRows }, { data: conn }, { data: perfRows }, liProfile, { data: queue }, { data: siblings }] = await Promise.all([
    s.supabase.from("claims").select("*").eq("draft_id", id).order("created_at"),
    s.supabase.from("linkedin_connections").select("status").eq("user_id", s.user.id).eq("app", "share").maybeSingle(),
    s.supabase.from("publications").select("published_at, stats_snapshots(checkpoint, impressions)").eq("user_id", s.user.id).is("error", null).limit(100),
    getLinkedInProfile(s.supabase, s.user.id),
    s.supabase.from("drafts").select("id").eq("user_id", s.user.id).in("status", ["drafted", "needs_proof", "ready"]).order("created_at", { ascending: false }).limit(200),
    d.variant_group
      ? s.supabase.from("drafts").select("id").eq("user_id", s.user.id).eq("variant_group", d.variant_group).order("created_at")
      : Promise.resolve({ data: [] as { id: string }[] }),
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
      author={{ name: s.profile.display_name || "You", headline: liProfile?.headline ?? null }}
      nav={{ ...neighbours((queue ?? []).map((q) => q.id), id), variants: (siblings ?? []).map((v) => v.id) }}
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
  author,
  nav,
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
  author: { name: string; headline: string | null };
  nav: Nav;
}) {
  const plan = planOf(planKey);
  const tomorrow = new Date(nowMs() + 86_400_000);
  const plain = buildPlainText(d);
  const editable = d.status !== "published";
  const gate = approvalGate(d, hasProfile);
  const canApprove = gate.ok;
  const isApproved = d.status === "approved" || d.status === "scheduled";
  const factual = claims.filter((c) => c.verdict !== "opinion");
  const steps = gateSteps(d, hasProfile, { supported: factual.filter((c) => c.verdict === "supported").length, total: factual.length });
  const day = toWallClockInput(tomorrow, tz).slice(0, 11);
  const slotOptions = slots.map((sl) => ({ value: `${day}${String(sl.hour).padStart(2, "0")}:00`, label: `Tomorrow ${String(sl.hour).padStart(2, "0")}:00`, hint: sl.reason }));
  const variantIndex = nav.variants.indexOf(d.id);

  const publishCard = (
    <section className={cx(surface, "p-5")} aria-labelledby="publish-h">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="publish-h" className="font-display text-lg font-semibold">
          {isApproved ? "Publish" : d.status === "published" ? "Published" : "Approve"}
        </h2>
        <DraftStatusBadge draft={d} />
      </div>
      <div className="space-y-4">
        {!isApproved && d.status !== "published" && (
          <div className="space-y-2">
            {canApprove ? (
              <form action={approveDraft}>
                <input type="hidden" name="id" value={d.id} />
                <SubmitButton id="approve-btn" className={`${btn.primary} w-full py-3 text-[15px]`} pendingText="Approving…">
                  <Check aria-hidden className="h-4 w-4" strokeWidth={3} /> Approve this exact text
                </SubmitButton>
              </form>
            ) : (
              <button type="button" id="approve-btn" disabled className={`${btn.primary} w-full py-3 text-[15px]`}>
                <Check aria-hidden className="h-4 w-4" strokeWidth={3} /> Approve this exact text
              </button>
            )}
            <p className="text-center text-xs text-muted">
              {canApprove ? "Nothing posts without this click. Then pick a time or copy it." : (gate.reason ?? "Approve unlocks when the fact-check passes and the draft fits your profile.")}{" "}
              {gate.needsProfile && (
                <Link href="/dashboard/voice#linkedin-profile" className="font-semibold text-accent-ink underline">
                  Import your LinkedIn profile
                </Link>
              )}
            </p>
          </div>
        )}
        {isApproved && (
          <>
            {d.status === "scheduled" && d.scheduled_for ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent-soft px-4 py-3 text-sm text-ink">
                <span>
                  Scheduled by you for <strong>{formatInTz(d.scheduled_for, tz)}</strong> ({tz})
                </span>
                <form action={unscheduleDraft}>
                  <input type="hidden" name="id" value={d.id} />
                  <SubmitButton className={btn.ghost}>Unschedule</SubmitButton>
                </form>
              </div>
            ) : plan.apiPublishing ? (
              connected ? (
                <form action={scheduleDraft} className="space-y-3">
                  <input type="hidden" name="id" value={d.id} />
                  <SlotPicker name="when" tz={tz} defaultValue={slotOptions[0]?.value ?? `${day}08:00`} options={slotOptions} />
                  <SubmitButton className={`${btn.primary} w-full`}>Schedule at this time</SubmitButton>
                  <p className="text-xs text-muted">Suggested from your own logged stats. {slots[0]?.reason}</p>
                </form>
              ) : (
                <p className="text-sm text-muted">
                  <Link href="/dashboard/settings#linkedin" className="font-semibold text-accent-ink underline">
                    Connect LinkedIn
                  </Link>{" "}
                  to publish or schedule with one tap, or use copy-paste.
                </p>
              )
            ) : (
              <p className="text-sm text-muted">
                One-tap publishing and scheduling are on paid plans.{" "}
                <Link href="/dashboard/settings#billing" className="font-semibold text-accent-ink underline">
                  Upgrade
                </Link>
              </p>
            )}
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
            <form action={markPostedAction} className="space-y-2 border-t border-line pt-4">
              <input type="hidden" name="id" value={d.id} />
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-muted">Posted it yourself? Paste the post link (optional)</span>
                <input name="post_url" className={input} placeholder="https://www.linkedin.com/feed/update/…" />
              </label>
              <SubmitButton className={btn.secondary}>Mark as posted</SubmitButton>
            </form>
          </>
        )}
        {d.status === "published" && <Notice kind="success">Published. Log its stats in Analytics.</Notice>}
        {d.status !== "published" && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            {d.status === "rejected" ? (
              <form action={restoreDraft}>
                <input type="hidden" name="id" value={d.id} />
                <SubmitButton className={btn.ghost}>Restore</SubmitButton>
              </form>
            ) : (
              <form action={rejectDraft}>
                <input type="hidden" name="id" value={d.id} />
                <UndoSubmit className={btn.ghost} message="Rejecting this draft…">
                  Reject
                </UndoSubmit>
              </form>
            )}
            <form action={deleteDraft}>
              <input type="hidden" name="id" value={d.id} />
              <UndoSubmit className={btn.ghost} message="Deleting this draft…">
                Delete
              </UndoSubmit>
            </form>
          </div>
        )}
      </div>
    </section>
  );

  const imageForm = editable ? (
    <div className="mt-4 border-t border-line pt-4">
      {imageUrl ? (
        <form action={removeImage} className="flex items-center gap-3">
          <input type="hidden" name="id" value={d.id} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} alt="Attached" className="h-16 w-16 rounded-lg object-cover" />
          <SubmitButton className={btn.ghost}>Remove image</SubmitButton>
        </form>
      ) : (
        <form action={attachImage} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={d.id} />
          <input type="file" name="image" accept="image/jpeg,image/png,image/gif" aria-label="Image" className="max-w-full text-xs text-muted file:mr-2 file:rounded-lg file:border file:border-line file:bg-paper file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-ink-2" />
          <SubmitButton className={btn.secondary}>Attach image</SubmitButton>
          {!plan.images && <span className="text-xs text-muted">Paid plans</span>}
        </form>
      )}
    </div>
  ) : null;

  return (
    <>
      <DraftShortcuts prev={nav.prev} next={nav.next} />
      <div className="mb-5 flex animate-rise flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <Eyebrow>
            <Link href="/dashboard/drafts" className="hover:text-ink">
              Drafts
            </Link>{" "}
            / {d.research_source_id ? "Topic research" : "Draft"}
            {nav.variants.length > 1 && variantIndex >= 0 ? ` · variant ${variantIndex + 1} of ${nav.variants.length}` : ""}
          </Eyebrow>
          <h1 className="mt-1 max-w-3xl font-display text-[28px] font-semibold leading-tight text-ink">{d.topic_text || d.hook || "Review draft"}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {nav.variants.length > 1 && (
            <nav aria-label="Variants" className="inline-flex gap-0.5 rounded-[10px] border border-line bg-paper p-0.5 text-xs">
              {nav.variants.map((vid, i) => (
                <Link
                  key={vid}
                  href={`/dashboard/drafts/${vid}`}
                  aria-current={vid === d.id ? "page" : undefined}
                  className={cx("rounded-[7px] px-2.5 py-1 font-semibold", vid === d.id ? "bg-card text-ink shadow-card ring-1 ring-line" : "text-muted hover:text-ink")}
                >
                  Variant {String.fromCharCode(65 + i)}
                </Link>
              ))}
            </nav>
          )}
          {editable && (
            <form action={recheckDraft}>
              <input type="hidden" name="id" value={d.id} />
              <SubmitButton id="recheck-btn" className={btn.secondary} pendingText="Checking…">
                <RefreshCw aria-hidden className="h-4 w-4" /> Re-check
              </SubmitButton>
            </form>
          )}
          <Link href="/dashboard/drafts" className={btn.ghost}>
            <ArrowLeft aria-hidden className="h-4 w-4" /> All drafts
          </Link>
        </div>
      </div>
      <FlashMessages {...f} />
      {preview && (
        <div className="mb-4">
          <Notice kind="warning">
            Preview mode: sample drafts checked against a sample profile. Try:{" "}
            {SAMPLE_IDS.map((sid, i) => (
              <span key={sid}>
                {i > 0 && " · "}
                <Link href={`/dashboard/drafts/${sid}`} className="font-semibold underline">
                  {sid === "sample" ? "aligned" : sid.replace("sample-", "").replace("-", " ")}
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
      <GateStepper steps={steps} className="mb-5 animate-rise" />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <DraftWorkbench
          id={d.id}
          hook={d.hook}
          body={d.body}
          hashtags={d.hashtags}
          articleUrl={d.article_url}
          claims={claims.map((c) => ({ id: c.id, claim_text: c.claim_text, verdict: c.verdict }))}
          editable={editable}
          isApproved={isApproved}
          aiEnabled={configured.ai() && !preview}
          author={author}
          imageUrl={imageUrl}
          saveAction={saveDraft}
          quickEditAction={quickEditDraft}
          side={publishCard}
          below={imageForm}
        />

        <div className="space-y-4">
          <Card title="Claims" icon={<ShieldCheck />} description="Checked against your sources. Research can never prove things about you.">
            <div className="mb-3 rounded-xl border border-line bg-paper p-3">
              <Eyebrow className="mb-1">Profile fit</Eyebrow>
              <ProfileCheckBadge check={d.profile_check} reason={hasProfile ? d.profile_check_reason : "Import your LinkedIn profile to run this check."} showReason />
              {!hasProfile && (
                <Link href="/dashboard/voice#linkedin-profile" className="mt-1 block text-xs font-semibold text-accent-ink underline">
                  Import profile →
                </Link>
              )}
            </div>
            {claims.length === 0 ? (
              <p className="text-sm text-muted">No claims checked yet. Save or re-check the draft.</p>
            ) : (
              <ul className="stagger space-y-2">
                {claims.map((c) => {
                  const col = verdictColor(c.verdict);
                  return (
                    <li key={c.id} id={`claim-${c.id}`} className={`scroll-mt-24 rounded-xl border border-l-[3px] border-line bg-paper p-3 text-sm ${borderClass[col]}`}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-ink">{c.claim_text}</p>
                        <Badge color={col === "gray" ? "blue" : col}>{verdictText[c.verdict]}</Badge>
                      </div>
                      {c.explanation && <p className="mt-1 text-xs text-ink-2">{c.explanation}</p>}
                      {c.evidence_excerpt && <p className="mt-1 font-mono text-[11px] leading-relaxed text-muted">“{c.evidence_excerpt}”</p>}
                      {research?.facts
                        .filter((rf) => c.source_fact_ids.includes(rf.id))
                        .slice(0, 1)
                        .map((rf) => (
                          <a key={rf.id} href={rf.source_url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-info hover:underline">
                            Web research · {hostOf(rf.source_url)} [{research.facts.indexOf(rf) + 1}] <ExternalLink aria-hidden className="h-3 w-3" />
                          </a>
                        ))}
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-4 text-xs text-muted">
              Missing proof?{" "}
              <Link href="/dashboard/sources" className="font-semibold text-accent-ink underline">
                Add a source
              </Link>{" "}
              and re-check.
            </p>
          </Card>

          {research && (
            <Card title="Research sources" description={`Web findings for "${research.topic}", researched ${formatInTz(research.createdAt, tz)} (${tz}). They can never prove things about you.`}>
              {research.facts.length === 0 ? (
                <p className="text-sm text-muted">No findings were saved for this research run.</p>
              ) : (
                <ol className="space-y-0">
                  {research.facts.map((rf, i) => (
                    <li key={rf.id} className="flex gap-3 border-t border-line py-2.5 text-sm first:border-t-0 first:pt-0">
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-info-soft text-[11px] font-bold text-info">{i + 1}</span>
                      <div className="min-w-0">
                        <p className="text-ink">{rf.fact_text}</p>
                        <a href={rf.source_url} target="_blank" rel="noopener noreferrer nofollow" className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-xs font-semibold text-info hover:underline">
                          {rf.source_title ? `${rf.source_title} · ` : ""}
                          {hostOf(rf.source_url)} <ExternalLink aria-hidden className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              <p className="mt-3 text-xs text-muted">Researched facts aren&apos;t confirmed by you. Open the links before approving.</p>
            </Card>
          )}

          <div className="hidden rounded-xl border border-dashed border-line-strong p-3 text-xs text-muted xl:block">
            <p className="mb-1 flex items-center gap-1.5 font-semibold text-ink-2">
              <Keyboard aria-hidden className="h-3.5 w-3.5" /> Shortcuts
            </p>
            <kbd className="kbd">A</kbd> approve · <kbd className="kbd">R</kbd> re-check · <kbd className="kbd">J</kbd>/<kbd className="kbd">K</kbd> next/previous draft
          </div>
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
