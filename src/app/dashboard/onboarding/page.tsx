import Link from "next/link";
import { ArrowRight, Check, FileSearch, Layers, Lock, Mic, PartyPopper, ShieldCheck, UserRound } from "lucide-react";
import { SubmitButton } from "@/components/client";
import { LinkedInProfileCard } from "@/components/linkedin-profile-card";
import { btn, ButtonLink, Card, cx, Eyebrow, FlashMessages, Meter, PageHeader } from "@/components/ui";
import { flash } from "@/lib/page";
import { getAppSession } from "@/lib/session";
import { getLinkedInProfile } from "@/lib/services/profile";
import { onboardingStep, type OnboardingKey } from "@/lib/onboarding";
import { giveConsent } from "./actions";

export const metadata = { title: "Welcome" };

const STEPS = [
  { key: "profile", label: "Profile", icon: UserRound, title: "Import your LinkedIn profile", body: "Every draft is checked against your headline, About and past posts. Drafts can't be approved until this is in." },
  { key: "voice", label: "Voice", icon: Mic, title: "Teach Postwise your voice", body: "Paste 5–20 of your own past posts. Postwise builds a voice card: your hooks, sentence length, emoji habits and the words you never use.", href: "/dashboard/voice", cta: "Open voice settings" },
  { key: "proof", label: "Proof", icon: FileSearch, title: "Add your proof", body: "Public GitHub repos, your resume, certificates or a brag list. The fact-check only passes claims backed by these.", href: "/dashboard/sources", cta: "Add a source" },
  { key: "pillars", label: "Pillars", icon: Layers, title: "Pick 2–4 content pillars", body: "Themes you want to be known for. Daily ideas rotate across them with no repeats inside 14 days.", href: "/dashboard/voice#pillars", cta: "Add pillars" },
] as const;
type StepKey = OnboardingKey;

export default async function Onboarding({ searchParams }: PageProps<"/dashboard/onboarding">) {
  const sp = await searchParams;
  const f = flash(sp);
  const s = await getAppSession();
  const consented = s.mode === "preview" || Boolean(s.profile.consented_at);
  const done: Record<StepKey, boolean> = { profile: false, voice: false, proof: false, pillars: false };
  let liProfile = null;
  if (s.mode === "live" && consented) {
    const head = { count: "exact" as const, head: true };
    const [li, v, src, p] = await Promise.all([
      getLinkedInProfile(s.supabase, s.user.id),
      s.supabase.from("voice_profiles").select("id", head).eq("user_id", s.user.id),
      s.supabase.from("sources").select("id", head).eq("user_id", s.user.id),
      s.supabase.from("pillars").select("id", head).eq("user_id", s.user.id),
    ]);
    liProfile = li;
    done.profile = Boolean(li);
    done.voice = (v.count ?? 0) > 0;
    done.proof = (src.count ?? 0) > 0;
    done.pillars = (p.count ?? 0) > 0;
  }
  const doneCount = Object.values(done).filter(Boolean).length;
  const current = onboardingStep(done, sp.step);
  const idx = STEPS.findIndex((x) => x.key === current);
  const step = idx >= 0 ? STEPS[idx] : null;
  const next = idx >= 0 && idx < STEPS.length - 1 ? STEPS[idx + 1].key : null;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Getting started" title="Welcome to Postwise" description="Four short steps. You can skip any of them and come back later." />
      <FlashMessages {...f} />

      <ol aria-label="Setup steps" className="mb-5 grid grid-cols-4 gap-2">
        {STEPS.map((x, i) => {
          const Icon = x.icon;
          const isCur = consented && x.key === current;
          return (
            <li key={x.key}>
              <Link
                href={consented ? `/dashboard/onboarding?step=${x.key}` : "#consent"}
                aria-current={isCur ? "step" : undefined}
                className={cx("flex items-center gap-2.5 rounded-xl border p-3 transition", isCur ? "border-accent bg-accent-soft" : "border-line bg-card hover:border-line-strong")}
              >
                <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-full", done[x.key] ? "animate-pop bg-proof-strong text-on-proof" : isCur ? "bg-accent text-on-accent" : "bg-paper-2 text-muted ring-1 ring-line")}>
                  {done[x.key] ? <Check aria-hidden className="h-4 w-4" strokeWidth={3} /> : <Icon aria-hidden className="h-4 w-4" />}
                </span>
                <span className="hidden min-w-0 sm:block">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted">Step {i + 1}</span>
                  <span className="block truncate text-sm font-semibold text-ink">{x.label}</span>
                </span>
                <span className="sr-only">{done[x.key] ? "(done)" : ""}</span>
              </Link>
            </li>
          );
        })}
      </ol>
      <div className="mb-6">
        <Meter value={doneCount} max={4} tone="proof" label={<><span>{doneCount} of 4 done</span><span>{doneCount === 4 ? "All set" : ""}</span></>} />
      </div>

      {!consented ? (
        <Card id="consent" icon={<Lock />} title="First, here's exactly what we do with your data">
          <ul className="grid gap-3 text-sm text-ink-2 sm:grid-cols-2">
            {[
              ["Your writing stays yours.", "Sample posts, drafts and brag lists are used only to write and fact-check your posts."],
              ["Sources.", "GitHub data is read through GitHub's API. Resumes and certificates are stored privately; only you can access them."],
              ["You approve every post.", "Postwise never posts, comments, DMs or invites on its own. Scheduled posts go out only at the time you picked."],
              ["LinkedIn access is optional and separate.", "If you connect it, we store an encrypted token that can only create posts you approved."],
              ["Pasted comments are deleted after 48 hours.", "Export or delete everything from Settings."],
              ["AI.", "Drafting, topic research and checks use the OpenAI API."],
            ].map(([t, b]) => (
              <li key={t} className="flex gap-2.5 rounded-xl border border-line bg-paper p-3">
                <ShieldCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-proof" />
                <span>
                  <strong className="text-ink">{t}</strong> {b}
                </span>
              </li>
            ))}
          </ul>
          <form action={giveConsent} className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="agree" className="mt-1 accent-[var(--accent)]" />
              <span>
                I&apos;ve read and agree to the{" "}
                <Link href="/terms" className="font-semibold underline" target="_blank">
                  Terms
                </Link>{" "}
                and{" "}
                <Link href="/privacy" className="font-semibold underline" target="_blank">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
            <SubmitButton className={btn.primary}>
              Agree and continue <ArrowRight aria-hidden className="h-4 w-4" />
            </SubmitButton>
          </form>
        </Card>
      ) : current === "done" ? (
        <Card className="relative overflow-hidden text-center">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(400px_200px_at_50%_0%,var(--proof-soft),transparent_70%)]" aria-hidden />
          <div className="relative py-6">
            <span className="mx-auto grid h-16 w-16 animate-pop place-items-center rounded-full bg-proof-strong text-on-proof shadow-pop">
              <PartyPopper aria-hidden className="h-8 w-8" />
            </span>
            <h2 className="mt-4 font-display text-2xl font-semibold">You&apos;re all set.</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-ink-2">Postwise knows your voice, your profile and your proof. Your first fact-checked draft is one click away.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <ButtonLink href="/dashboard/drafts#topic">Draft from a topic</ButtonLink>
              <ButtonLink href="/dashboard" variant="secondary">
                Go to Today
              </ButtonLink>
            </div>
          </div>
        </Card>
      ) : step?.key === "profile" ? (
        <div className="animate-rise space-y-3">
          <LinkedInProfileCard profile={liProfile} back="/dashboard/onboarding" preview={s.mode === "preview"} />
          <div className="flex justify-end">
            <Link href={`/dashboard/onboarding?step=${next}`} className={btn.ghost}>
              {done.profile ? "Next" : "Skip for now"} <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          </div>
        </div>
      ) : step ? (
        <Card className="animate-rise">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
              <step.icon aria-hidden className="h-7 w-7" />
            </span>
            <div className="flex-1">
              <Eyebrow>
                Step {idx + 1} of 4 {done[step.key] && "· done"}
              </Eyebrow>
              <h2 className="mt-1 font-display text-2xl font-semibold">{step.title}</h2>
              <p className="mt-1.5 text-sm text-ink-2">{step.body}</p>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <Link href={`/dashboard/onboarding?step=${STEPS[Math.max(0, idx - 1)].key}`} className={btn.ghost}>
              Back
            </Link>
            <div className="flex gap-2">
              <Link href={next ? `/dashboard/onboarding?step=${next}` : "/dashboard"} className={btn.ghost}>
                {done[step.key] ? "Next" : "Skip for now"}
              </Link>
              {"href" in step && (
                <ButtonLink href={step.href}>
                  {step.cta} <ArrowRight aria-hidden className="h-4 w-4" />
                </ButtonLink>
              )}
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
