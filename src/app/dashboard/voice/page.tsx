import { SubmitButton } from "@/components/client";
import { Badge, btn, Card, EmptyState, Field, FlashMessages, input, PageHeader } from "@/components/ui";
import { LinkedInProfileCard } from "@/components/linkedin-profile-card";
import { flash } from "@/lib/page";
import { getLinkedInProfile, type StoredLinkedInProfile } from "@/lib/services/profile";
import { getAppSession } from "@/lib/session";
import type { Pillar } from "@/lib/types";
import type { StyleCard } from "@/lib/voice";
import { addPillar, deletePillar, saveVoice, updatePillar } from "./actions";

export const metadata = { title: "Voice & pillars" };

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
      <PageHeader title="Voice & pillars" description="Paste 5–20 of your own past posts. Postwise learns how you write; it never copies other people's content." />
      <FlashMessages {...f} />
      <div className="mb-4">
        <LinkedInProfileCard profile={liProfile} back="/dashboard/voice" preview={s.mode === "preview"} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Your voice" className="xl:col-span-2">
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
                  <input type="range" min={0} max={10} name={String(name)} defaultValue={Number(val ?? 5)} className="w-full accent-indigo-600" />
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

        <Card title="Style card" description={card ? <Badge color={card.source === "llm" ? "blue" : "gray"}>{card.source === "llm" ? "AI-refined" : "Offline analysis"}</Badge> : undefined}>
          {card ? (
            <div className="space-y-3 text-sm">
              <p className="text-slate-700">{card.summary}</p>
              {card.hookPatterns.length > 0 && (
                <div>
                  <p className="font-medium text-slate-900">Hook patterns</p>
                  <ul className="mt-1 list-disc pl-5 text-slate-600">
                    {card.hookPatterns.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}
              {card.signaturePhrases.length > 0 && (
                <p>
                  <span className="font-medium text-slate-900">Signature phrases:</span> {card.signaturePhrases.join(" · ")}
                </p>
              )}
              {card.wordsToAvoid.length > 0 && (
                <p>
                  <span className="font-medium text-slate-900">Avoid:</span> {card.wordsToAvoid.join(", ")}
                </p>
              )}
            </div>
          ) : (
            <EmptyState title="No style card yet">Save a few sample posts to build one.</EmptyState>
          )}
        </Card>
      </div>

      <div id="pillars" className="mt-4">
        <Card title="Content pillars" description="2–4 themes you want to be known for. Higher weight = picked more often by the rotation engine.">
          {pillars.length === 0 ? (
            <EmptyState title="No pillars yet">Examples: &quot;Building in public&quot;, &quot;Career lessons&quot;, &quot;Frontend tips&quot;.</EmptyState>
          ) : (
            <ul className="divide-y divide-slate-100">
              {pillars.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium text-slate-900">
                      {p.name} {!p.active && <Badge>paused</Badge>}
                    </p>
                    {p.description && <p className="text-sm text-slate-500">{p.description}</p>}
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
