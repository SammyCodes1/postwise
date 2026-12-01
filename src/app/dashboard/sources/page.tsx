import { Award, Code2, FileText, Globe, Link2, ListChecks, ShieldCheck } from "lucide-react";
import { SubmitButton } from "@/components/client";
import { Badge, btn, Card, EmptyState, FlashMessages, input, PageHeader } from "@/components/ui";
import { flash } from "@/lib/page";
import { planOf } from "@/lib/plans";
import { getAppSession } from "@/lib/session";
import type { Source, SourceFact } from "@/lib/types";
import { addBragAction, addCertAction, confirmFact, deleteFact, deleteSource, importGithubAction, uploadResumeAction } from "./actions";

export const metadata = { title: "Sources" };

const typeIcon: Record<Source["type"], typeof FileText> = { github: Code2, resume: FileText, cert: Award, manual: ListChecks, url: Link2, research: Globe };
const typeLabel: Record<Source["type"], string> = { github: "GitHub", resume: "Resume", cert: "Certificate", manual: "Brag list", url: "Link", research: "Web research" };

export default async function SourcesPage({ searchParams }: PageProps<"/dashboard/sources">) {
  const f = flash(await searchParams);
  const s = await getAppSession();
  let sources: Source[] = [];
  let facts: SourceFact[] = [];
  if (s.mode === "live") {
    const [a, b] = await Promise.all([
      s.supabase.from("sources").select("*").eq("user_id", s.user.id).order("created_at", { ascending: false }),
      s.supabase.from("source_facts").select("id, source_id, fact_text, fact_type, evidence_excerpt, evidence_locator, confidence, user_confirmed, created_at").eq("user_id", s.user.id).order("created_at"),
    ]);
    sources = (a.data ?? []) as Source[];
    facts = (b.data ?? []) as SourceFact[];
  }
  const plan = planOf(s.mode === "live" ? s.profile.plan : "free");

  return (
    <>
      <PageHeader
        eyebrow="Proof & sources"
        title="Sources"
        description="Your proof. Every factual sentence in a draft must be backed by one of these facts, and each fact keeps the evidence it came from."
      />
      <FlashMessages {...f} />
      {plan.maxSources !== null && (
        <p className="mb-4 text-sm text-muted">
          {plan.label} plan: {plan.maxSources} source (GitHub, resume, cert or link). Brag lists are always free.
        </p>
      )}
      {sources.length > 0 && (
        <div className="stagger mb-5 grid grid-cols-3 gap-3">
          {[
            ["Sources", sources.length],
            ["Facts", facts.length],
            ["Confirmed", facts.filter((x) => x.user_confirmed).length],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl border border-line bg-card p-4 shadow-card">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{k}</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{v}</p>
            </div>
          ))}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card icon={<Code2 />} title="GitHub" description="Public repos, READMEs, languages and stars via GitHub's official API. Read-only.">
          <form action={importGithubAction} className="flex gap-2">
            <input name="username" className={input} placeholder="your-github-username" required />
            <SubmitButton className={btn.primary} pendingText="Importing…">
              Import
            </SubmitButton>
          </form>
        </Card>
        <Card icon={<FileText />} title="Resume (PDF)" description="Stored privately. We extract roles, dates and achievements with page references.">
          <form action={uploadResumeAction} className="flex flex-wrap gap-2">
            <input type="file" name="file" accept="application/pdf" className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-paper-2 file:px-3 file:py-1.5 file:font-semibold file:text-ink" required />
            <SubmitButton className={btn.primary} pendingText="Reading…">
              Upload
            </SubmitButton>
          </form>
        </Card>
        <Card icon={<Award />} title="Certificate" description='Marked "verified" only when you confirm it.'>
          <form action={addCertAction} className="grid gap-3 sm:grid-cols-2">
            <input name="title" className={input} placeholder="AWS Certified Cloud Practitioner" required />
            <input name="issuer" className={input} placeholder="Issuer (e.g. Amazon Web Services)" />
            <input name="issued" className={input} placeholder="Issued (e.g. March 2025)" />
            <input name="credential_id" className={input} placeholder="Credential ID" />
            <input name="url" className={`${input} sm:col-span-2`} placeholder="https://credential URL (optional)" />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="confirmed" /> I confirm I hold this certificate
            </label>
            <SubmitButton className={btn.primary}>Add certificate</SubmitButton>
          </form>
        </Card>
        <Card icon={<ListChecks />} title="Brag list" description="Things you're proud of, in your own words. One per line. These count as confirmed facts.">
          <form action={addBragAction} className="space-y-3">
            <input name="title" className={input} placeholder="Title (optional)" />
            <textarea name="lines" rows={4} className={input} placeholder={"Mentored 5 junior developers in 2025\nSpoke at DevFest Lagos 2024"} required />
            <input name="url" className={input} placeholder="Optional link backing these up (https://…)" />
            <SubmitButton className={btn.primary}>Add facts</SubmitButton>
          </form>
        </Card>
      </div>

      <div className="mt-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-ink">Your facts</h2>
        {sources.length === 0 ? (
          <EmptyState icon={<ShieldCheck />} title="No sources yet">Add one above. Drafts can still be written as opinions and lessons without facts.</EmptyState>
        ) : (
          sources.map((src) => {
            const fs = facts.filter((x) => x.source_id === src.id);
            const Icon = typeIcon[src.type];
            const confirmed = fs.filter((x) => x.user_confirmed).length;
            return (
              <Card
                key={src.id}
                icon={<Icon />}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    {src.title} <Badge>{typeLabel[src.type]}</Badge> {src.verified_by_user && <Badge color="green">confirmed</Badge>}
                    <span className="text-xs font-normal text-muted tabular-nums">
                      {fs.length} fact{fs.length === 1 ? "" : "s"} · {confirmed} confirmed
                    </span>
                  </span>
                }
                actions={
                  <form action={deleteSource}>
                    <input type="hidden" name="id" value={src.id} />
                    <SubmitButton className={btn.ghost} confirm="Delete this source and all its facts?">
                      Delete source
                    </SubmitButton>
                  </form>
                }
              >
                {fs.length === 0 ? (
                  <p className="text-sm text-muted">No facts extracted.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {fs.map((fact) => (
                      <li key={fact.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-ink">
                            {fact.fact_text} <Badge>{fact.fact_type}</Badge> {fact.user_confirmed ? <Badge color="green">confirmed</Badge> : <Badge color="amber">unconfirmed</Badge>}
                          </p>
                          {fact.evidence_excerpt && (
                            <p className="mt-1 truncate text-xs text-muted">
                              Evidence: “{fact.evidence_excerpt}” {fact.evidence_locator &&
                                (/^https?:\/\//.test(fact.evidence_locator) ? (
                                  <a href={fact.evidence_locator} target="_blank" rel="noopener noreferrer nofollow" className="text-accent-ink underline">
                                    · source
                                  </a>
                                ) : (
                                  <span>· {fact.evidence_locator}</span>
                                ))}
                            </p>
                          )}
                        </div>
                        <div className="flex gap-1">
                          <form action={confirmFact}>
                            <input type="hidden" name="id" value={fact.id} />
                            <input type="hidden" name="value" value={fact.user_confirmed ? "0" : "1"} />
                            <SubmitButton className={btn.secondary}>{fact.user_confirmed ? "Unconfirm" : "Confirm"}</SubmitButton>
                          </form>
                          <form action={deleteFact}>
                            <input type="hidden" name="id" value={fact.id} />
                            <SubmitButton className={btn.ghost}>Delete</SubmitButton>
                          </form>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })
        )}
      </div>
    </>
  );
}
