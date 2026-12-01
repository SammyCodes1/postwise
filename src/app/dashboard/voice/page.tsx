import { Layers, Mic } from "lucide-react";
import { SubmitButton } from "@/components/client";
import { Badge, btn, Card, EmptyState, Field, FlashMessages, input, PageHeader } from "@/components/ui";
import { LinkedInProfileCard } from "@/components/linkedin-profile-card";
import { flash } from "@/lib/page";
import { getLinkedInProfile, type StoredLinkedInProfile } from "@/lib/services/profile";
import { getAppSession } from "@/lib/session";
import type { Pillar } from "@/lib/types";
import type { StyleCard } from "@/lib/voice";
import { addPillar, deletePillar, saveVoice, updatePillar } from "./actions";

export const metadata = { title: "Voice & profile" };

type Voice = {
  sample_posts: string[];
  tone: { casual?: number; playful?: number; detailed?: number };
  audience: string | null;
  do_words: string[];
  dont_words: string[];
  emoji_policy: string;
  cta_style: string | null;
  style_card: StyleCard | null;
};

export default async function VoicePage({ searchParams }: PageProps<"/dashboard/voice">) {
  const f = flash(await searchParams);
  const s = await getAppSession();
  let voice: Voice | null = null;
  let pillars: Pillar[] = [];
  let liProfile: StoredLinkedInProfile | null = null;
  if (s.mode === "live") {
    const [v, p, li] = await Promise.all([
      s.supabase.from("voice_profiles").select("*").eq("user_id", s.user.id).maybeSingle(),
      s.supabase.from("pillars").select("*").eq("user_id", s.user.id).order("created_at"),
      getLinkedInProfile(s.supabase, s.user.id),
    ]);
    liProfile = li;
    voice = v.data as Voice | null;
    pillars = (p.data ?? []) as Pillar[];
  }
  const card = voice?.style_card;

  return (
    <>
      <PageHeader title="Voice & profile" description="Paste 5–20 of your own past posts. Postwise learns how you write; it never copies other people's content." />
      <FlashMessages {...f} />
      <div className="mb-4">
        <LinkedInProfileCard profile={liProfile} back="/dashboard/voice" preview={s.mode === "preview"} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Your voice" icon={<Mic />} className="xl:col-span-2">
          <form action={saveVoice} className="space-y-4">
            <Field label="Sample posts" hint="Separate posts with a line containing --- . Only paste posts you wrote.">
              <textarea name="samples" rows={10} className={input} defaultValue={(voice?.sample_posts ?? []).join("\n---\n")} placeholder={"My first post...\n---\nMy second post..."} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              {[
                ["tone_casual", "Formal ↔ Casual", voice?.tone?.casual],
                ["tone_playful", "Serious ↔ Playful", voice?.tone?.playful],
                ["tone_detailed", "Concise ↔ Detailed", voice?.tone?.detailed],
              ].map(([name, label, val]) => (
                <Field key={String(name)} label={String(label)}>
                  <input type="range" min={0} max={10} name={String(name)} defaultValue={Number(val ?? 5)} className="w-full accent-[var(--accent)]" />
                </Field>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Audience" hint="Who are you writing for?">
                <input name="audience" className={input} defaultValue={voice?.audience ?? ""} placeholder="Junior developers in Lagos" />
              </Field>
              <Field label="Call-to-action style">
                <input name="cta_style" className={input} defaultValue={voice?.cta_style ?? ""} placeholder="End with a genuine question" />
              </Field>
              <Field label="Words you like" hint="Comma-separated">
                <input name="do_words" className={input} defaultValue={(voice?.do_words ?? []).join(", ")} />
              </Field>
              <Field label="Never use these words" hint="Drafts containing them can't be approved">
                <input name="dont_words" className={input} defaultValue={(voice?.dont_words ?? []).join(", ")} placeholder="synergy, game-changer, delve" />
              </Field>
              <Field label="Emoji">
                <select name="emoji_policy" className={input} defaultValue={voice?.emoji_policy ?? "light"}>
                  <option value="none">None</option>
                  <option value="light">Light</option>
                  <option value="heavy">Plenty</option>
                </select>
              </Field>
            </div>
            <SubmitButton className={btn.primary} pendingText="Building style card…">
              Save and build style card
            </SubmitButton>
          </form>
        </Card>

        <Card title="Voice card" icon={<Mic />} description={card ? <Badge color={card.source === "llm" ? "blue" : "gray"}>{card.source === "llm" ? "AI-refined" : "Offline analysis"}</Badge> : "How Postwise writes as you."}>
          {card || voice ? (
            <div className="space-y-4 text-sm">
              {card && <p className="text-ink-2">{card.summary}</p>}
              <div className="space-y-2.5">
                {(
                  [
                    ["Formal", "Casual", voice?.tone?.casual],
                    ["Serious", "Playful", voice?.tone?.playful],
                    ["Concise", "Detailed", voice?.tone?.detailed],
                  ] as const
                ).map(([a, b, v]) => (
                  <div key={a}>
                    <div className="mb-1 flex justify-between text-[11px] font-semibold text-muted">
                      <span>{a}</span>
                      <span>{b}</span>
                    </div>
                    <div className="relative h-1.5 rounded-full bg-line" role="img" aria-label={`${a} to ${b}: ${v ?? 5} of 10`}>
                      <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-accent shadow-card" style={{ left: `${((v ?? 5) / 10) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              {card && (
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    ["Words/sentence", card.avgSentenceWords],
                    ["Emoji/post", card.emojiPerPost],
                    ["Point of view", card.pov.replace("-person", "")],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="rounded-xl bg-paper p-2 ring-1 ring-line">
                      <p className="font-display text-lg font-semibold text-ink">{String(v)}</p>
                      <p className="text-[10.5px] text-muted">{k}</p>
                    </div>
                  ))}
                </div>
              )}
              {card && card.hookPatterns.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold text-muted">Hook patterns</p>
                  <ul className="space-y-1 text-ink-2">
                    {card.hookPatterns.map((h) => (
                      <li key={h} className="flex gap-2">
                        <span className="text-accent" aria-hidden>
                          ›
                        </span>
                        {h}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {card && card.signaturePhrases.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {card.signaturePhrases.map((p) => (
                    <Badge key={p} color="accent">
                      {p}
                    </Badge>
                  ))}
                </div>
              )}
              {(card?.wordsToAvoid.length || voice?.dont_words.length) ? (
                <div>
                  <p className="mb-1 text-xs font-semibold text-muted">Never says</p>
                  <div className="flex flex-wrap gap-1.5">
                    {[...new Set([...(voice?.dont_words ?? []), ...(card?.wordsToAvoid ?? [])])].map((w) => (
                      <Badge key={w} color="red" className="line-through decoration-2">
                        {w}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyState icon={<Mic />} title="No voice card yet">
              Paste a few of your past posts and save. Your voice card appears here.
            </EmptyState>
          )}
        </Card>
      </div>

      <div id="pillars" className="mt-4">
        <Card icon={<Layers />} title="Content pillars" description="2–4 themes you want to be known for. Higher weight = picked more often by the rotation engine.">
          {pillars.length === 0 ? (
            <EmptyState icon={<Layers />} title="No pillars yet">Examples: &quot;Building in public&quot;, &quot;Career lessons&quot;, &quot;Frontend tips&quot;.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {pillars.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium text-ink">
                      {p.name} {!p.active && <Badge>paused</Badge>}
                    </p>
                    {p.description && <p className="text-sm text-muted">{p.description}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <form action={updatePillar} className="flex items-center gap-2 text-sm">
                      <input type="hidden" name="id" value={p.id} />
                      <label className="flex items-center gap-1">
                        Weight
                        <input type="number" name="weight" min={1} max={10} defaultValue={p.weight} className={`${input} w-16`} />
                      </label>
                      <label className="flex items-center gap-1">
                        <input type="checkbox" name="active" defaultChecked={p.active} /> Active
                      </label>
                      <SubmitButton className={btn.secondary}>Save</SubmitButton>
                    </form>
                    <form action={deletePillar}>
                      <input type="hidden" name="id" value={p.id} />
                      <SubmitButton className={btn.ghost} confirm="Remove this pillar?">
                        Remove
                      </SubmitButton>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <form action={addPillar} className="mt-4 grid gap-3 sm:grid-cols-[1fr_2fr_auto_auto] sm:items-end">
            <Field label="Name">
              <input name="name" className={input} placeholder="Building in public" />
            </Field>
            <Field label="Description">
              <input name="description" className={input} placeholder="What I'm shipping, what broke, what I learned" />
            </Field>
            <Field label="Weight">
              <input type="number" name="weight" min={1} max={10} defaultValue={1} className={`${input} w-20`} />
            </Field>
            <SubmitButton className={btn.primary}>Add pillar</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}
