import Link from "next/link";
import { MessageCircleReply, MessageSquarePlus, Users } from "lucide-react";
import { CopyButton, SubmitButton } from "@/components/client";
import { Badge, btn, Card, EmptyState, Field, FlashMessages, input, Notice, PageHeader } from "@/components/ui";
import { labelNeedsCaution, type CommentLabel } from "@/lib/copilot";
import { configured } from "@/lib/env";
import { flash } from "@/lib/page";
import { getAppSession } from "@/lib/session";
import { addTarget, commentAssistAction, deleteTarget, outreachAction, setReply } from "./actions";

export const metadata = { title: "Co-pilot" };

type Assist = { id: string; comment_text: string; label: CommentLabel | null; reply_drafts: string[]; status: string; created_at: string; purge_after: string };
type Target = { id: string; name: string; profile_url: string | null; why: string | null; topics: string[]; last_engaged_at: string | null };
type Outreach = { id: string; source_post_text: string; comment_drafts: string[]; created_at: string };

const labelColor: Record<CommentLabel, "green" | "blue" | "gray" | "red" | "amber"> = { genuine: "green", question: "blue", spam: "gray", hostile: "red", offer: "amber" };

export default async function CopilotPage({ searchParams }: PageProps<"/dashboard/copilot">) {
  const sp = await searchParams;
  const f = flash(sp);
  const tab = sp.tab === "comment" || sp.tab === "people" ? sp.tab : "reply";
  const s = await getAppSession();
  let assists: Assist[] = [];
  let targets: Target[] = [];
  let outreach: Outreach[] = [];
  if (s.mode === "live") {
    const [a, t, o] = await Promise.all([
      s.supabase.from("comment_assists").select("*").eq("user_id", s.user.id).neq("status", "dismissed").order("created_at", { ascending: false }).limit(20),
      s.supabase.from("engage_targets").select("*").eq("user_id", s.user.id).order("created_at"),
      s.supabase.from("outreach_drafts").select("*").eq("user_id", s.user.id).order("created_at", { ascending: false }).limit(10),
    ]);
    assists = (a.data ?? []) as Assist[];
    targets = (t.data ?? []) as Target[];
    outreach = (o.data ?? []) as Outreach[];
  }

  return (
    <>
      <PageHeader title="Co-pilot" description="Paste-in helpers for comments and outreach. Postwise drafts; you copy and post. Nothing is read from or sent to LinkedIn automatically." />
      <FlashMessages {...f} />
      {!configured.ai() && (
        <div className="mb-4">
          <Notice kind="warning">Reply and comment drafts need OPENAI_API_KEY. Comment labels still work offline.</Notice>
        </div>
      )}
      <nav aria-label="Co-pilot tools" className="mb-4 inline-flex flex-wrap gap-1 rounded-[12px] border border-line bg-card p-1 text-sm">
        {(
          [
            ["reply", "Reply to a comment", MessageCircleReply],
            ["comment", "Comment on a post", MessageSquarePlus],
            ["people", "People", Users],
          ] as const
        ).map(([k, label, Icon]) => (
          <Link key={k} href={`/dashboard/copilot${k === "reply" ? "" : `?tab=${k}`}`} aria-current={tab === k ? "page" : undefined} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${tab === k ? "bg-accent-soft text-accent-ink" : "text-muted hover:text-ink"}`}>
            <Icon aria-hidden className="h-4 w-4" /> {label}
            {k === "people" && targets.length > 0 && <span className="text-xs text-muted">{targets.length}</span>}
          </Link>
        ))}
      </nav>
      <div className="animate-rise">
        {tab === "reply" && (
        <Card icon={<MessageCircleReply />} title="Reply to a comment on your post" description="Paste the comment. You'll get a label (genuine, question, spam, hostile, offer) and 2 replies. Pasted comments are deleted after 48 hours.">
          <form action={commentAssistAction} className="space-y-3">
            <textarea name="comment" rows={4} className={input} placeholder="Paste the comment text…" required />
            <input name="url" className={input} placeholder="Comment link (optional, https://www.linkedin.com/…)" />
            <SubmitButton className={btn.primary} pendingText="Thinking…">
              Draft replies
            </SubmitButton>
          </form>
          <ul className="mt-4 space-y-3">
            {assists.map((a) => (
              <li key={a.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-ink-2">“{a.comment_text.slice(0, 240)}”</p>
                  {a.label && <Badge color={labelColor[a.label]}>{a.label}{labelNeedsCaution(a.label) ? " · flagged" : ""}</Badge>}
                </div>
                {a.reply_drafts.map((r, i) => (
                  <div key={i} className="mt-2 flex items-start justify-between gap-2 rounded bg-paper-2 p-2">
                    <p className="text-ink">{r}</p>
                    <CopyButton text={r} className={btn.ghost} />
                  </div>
                ))}
                <div className="mt-2 flex gap-2">
                  <form action={setReply}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="status" value="replied" />
                    <SubmitButton className={btn.ghost}>I replied</SubmitButton>
                  </form>
                  <form action={setReply}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="status" value="dismissed" />
                    <SubmitButton className={btn.ghost}>Dismiss</SubmitButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        )}

        {tab === "comment" && (
        <div id="outreach">
          <Card icon={<MessageSquarePlus />} title="Comment on someone else's post" description="Paste their post text. You get 3 thoughtful comment options to post manually. No automated commenting, ever.">
            <form action={outreachAction} className="space-y-3">
              <textarea name="post_text" rows={4} className={input} placeholder="Paste the post text…" required />
              <select name="target_id" className={input} defaultValue="">
                <option value="">Person (optional)</option>
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <SubmitButton className={btn.primary} pendingText="Drafting…">
                Draft comments
              </SubmitButton>
            </form>
            <ul className="mt-4 space-y-3">
              {outreach.map((o) => (
                <li key={o.id} className="rounded-lg border border-line p-3 text-sm">
                  <p className="truncate text-muted">On: “{o.source_post_text.slice(0, 120)}”</p>
                  {o.comment_drafts.map((c, i) => (
                    <div key={i} className="mt-2 flex items-start justify-between gap-2 rounded bg-paper-2 p-2">
                      <p className="text-ink">{c}</p>
                      <CopyButton text={c} className={btn.ghost} />
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          </Card>
        </div>
        )}
      </div>

      {tab === "people" && (
      <div id="people">
        <Card icon={<Users />} title="People to engage" description="A private list of people you want to build relationships with. Only what you type is stored. No invites or messages are ever sent.">
          {targets.length === 0 ? (
            <EmptyState icon={<Users />} title="No one yet">Add people you want to build relationships with. Only what you type is stored.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {targets.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                  <div>
                    <p className="font-medium text-ink">
                      {t.profile_url ? (
                        <a href={t.profile_url} target="_blank" rel="noreferrer" className="hover:underline">
                          {t.name}
                        </a>
                      ) : (
                        t.name
                      )}{" "}
                      {t.topics.map((tp) => (
                        <Badge key={tp}>{tp}</Badge>
                      ))}
                    </p>
                    {t.why && <p className="text-muted">{t.why}</p>}
                    <p className="text-xs text-muted">{t.last_engaged_at ? `Last engaged ${t.last_engaged_at.slice(0, 10)}` : "Not engaged yet"}</p>
                  </div>
                  <form action={deleteTarget}>
                    <input type="hidden" name="id" value={t.id} />
                    <SubmitButton className={btn.ghost}>Remove</SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <form action={addTarget} className="mt-4 grid gap-3 sm:grid-cols-4 sm:items-end">
            <Field label="Name">
              <input name="name" className={input} required />
            </Field>
            <Field label="Profile link (optional)">
              <input name="profile_url" className={input} placeholder="https://www.linkedin.com/in/…" />
            </Field>
            <Field label="Why / topics">
              <input name="why" className={input} placeholder="Writes about Postgres" />
              <input name="topics" className={`${input} mt-2`} placeholder="topics, comma-separated" />
            </Field>
            <SubmitButton className={btn.secondary}>Add person</SubmitButton>
          </form>
        </Card>
      </div>
      )}
    </>
  );
}
