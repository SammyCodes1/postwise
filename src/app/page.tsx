import { BadgeCheck, CalendarClock, Check, FileSearch, KeyRound, Mic, ShieldAlert, ShieldCheck, Sparkles, UserCheck, X } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site";
import { Badge, ButtonLink, cx, Eyebrow, surface } from "@/components/ui";
import { connection } from "next/server";
import { BetaIncluded } from "@/components/beta";
import { isFreeBeta, PLANS, type PlanId } from "@/lib/plans";

const steps = [
  { icon: Mic, title: "Teach it your voice", body: "Paste a few past posts and import your LinkedIn profile. Postwise learns your hooks, rhythm and the words you never use." },
  { icon: FileSearch, title: "Add your proof", body: "Public GitHub repos, your resume, certificates or a brag list. Or research a topic on the web. Every fact keeps its source." },
  { icon: ShieldCheck, title: "Two checks on every draft", body: "First: does it fit your profile and tone? Then: is every claim backed by a source? Contradictions block the post." },
  { icon: CalendarClock, title: "You approve, you pick the time", body: "Nothing goes out without your click. Publish now, drag it onto a day in the calendar, or copy and post it yourself." },
];

const principles = [
  { icon: KeyRound, title: "Official LinkedIn sign-in only", body: "LinkedIn's own OAuth. We never ask for your password, never use cookies, never scrape." },
  { icon: UserCheck, title: "Human in the loop, always", body: "You approve every post. No autopilot, no auto-comments, no auto-DMs, no bulk invites. Ever." },
  { icon: BadgeCheck, title: "No invented achievements", body: "Numbers, dates, repos and certs must match your sources. Web research can never prove things about you." },
  { icon: ShieldAlert, title: "Safety first", body: "Daily caps (1 by default), a Pause everything switch, automatic pause on API errors, and a full audit trail." },
];

export default async function Home() {
  await connection(); // read FREE_BETA at request time, not build time
  const beta = isFreeBeta();
  return (
    <>
      <SiteHeader pricingLabel={beta ? "Free beta" : "Pricing"} />
      <main>
        <section className="hero-glow">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-20 pt-16 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
            <div className="animate-rise">
              <Badge color="accent">
                <Sparkles aria-hidden className="h-3 w-3" /> Fact-checked against your own sources
              </Badge>
              <h1 className="mt-5 font-display text-[44px] font-semibold leading-[1.05] text-ink sm:text-[56px]">
                LinkedIn posts in your voice.
                <br />
                <span className="text-accent-ink">Every claim backed by proof.</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg text-ink-2">Postwise drafts, fact-checks and schedules your LinkedIn posts, and checks each one fits your profile. You approve every single one.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <ButtonLink href="/login" className="px-6 py-3 text-base">
                  Start free
                </ButtonLink>
                <ButtonLink href="/#how" variant="secondary" className="px-6 py-3 text-base">
                  See how it works
                </ButtonLink>
              </div>
              <p className="mt-5 text-sm text-muted">{beta ? "Free during beta · no card · official LinkedIn sign-in" : "Free plan · no card · official LinkedIn sign-in"}</p>
            </div>

            <div className="relative animate-rise [animation-delay:120ms]" aria-label="Example: a draft being fact-checked">
              <div className={cx(surface, "relative z-10 p-5 shadow-pop")}>
                <div className="flex items-center justify-between">
                  <Eyebrow>Review queue · build log</Eyebrow>
                  <span className="flex items-center gap-1" aria-hidden>
                    {[0, 1].map((i) => (
                      <span key={i} className="grid h-5 w-5 place-items-center rounded-full bg-proof-soft text-proof">
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                    ))}
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-accent-soft text-[10px] font-bold text-accent-ink">3</span>
                  </span>
                </div>
                <p className="mt-4 font-semibold text-ink">I rewrote our scheduler three times this month.</p>
                <p className="mt-2 text-[15px] leading-7 text-ink-2">
                  <span className="demo-hl">The first version ran on a daily cron</span> and missed half the slots. <span className="demo-hl d2">The repo is public on GitHub</span>. Here&apos;s what I learned about queues…
                </p>
                <div className="mt-4 space-y-2">
                  <div className="demo-verdict flex items-center justify-between gap-2 rounded-xl border border-l-[3px] border-line border-l-proof-strong bg-paper px-3 py-2 text-xs">
                    <span className="text-ink-2">
                      Evidence: <span className="font-mono">github:you/scheduler · README</span>
                    </span>
                    <Badge color="green">Supported</Badge>
                  </div>
                  <div className="demo-verdict d2 flex items-center justify-between gap-2 rounded-xl border border-l-[3px] border-line border-l-proof-strong bg-paper px-3 py-2 text-xs">
                    <span className="text-ink-2">
                      Evidence: <span className="font-mono">github.com/you/scheduler</span>
                    </span>
                    <Badge color="green">Supported</Badge>
                  </div>
                </div>
              </div>
              <div className={cx(surface, "absolute -bottom-8 -left-6 z-20 hidden items-center gap-2 px-3.5 py-2.5 text-sm shadow-pop sm:flex")}>
                <span className="grid h-6 w-6 place-items-center rounded-full bg-proof-strong text-on-proof">
                  <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
                <span>
                  <strong>Approved by you</strong> · Tue 08:30 WAT
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-16" aria-labelledby="compare-h">
          <h2 id="compare-h" className="text-center font-display text-3xl font-semibold text-ink">
            Not another generic AI post
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-sm text-muted">Illustrative example. Same topic, two very different posts.</p>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <div className={cx(surface, "p-6")}>
              <p className="flex items-center gap-2 text-sm font-semibold text-bad">
                <X aria-hidden className="h-4 w-4" /> Generic AI writer
              </p>
              <p className="mt-3 text-[15px] leading-7 text-ink-2">
                🚀 Excited to share that I 10x&apos;d our system performance! Leadership is about embracing the journey. What&apos;s your biggest lesson? 👇 #Growth #Mindset #Hustle
              </p>
              <ul className="mt-4 space-y-1.5 text-xs text-muted">
                <li>• &ldquo;10x&rdquo; isn&apos;t backed by anything</li>
                <li>• Doesn&apos;t sound like you, doesn&apos;t fit your profile</li>
                <li>• Engagement bait</li>
              </ul>
            </div>
            <div className={cx(surface, "p-6 ring-1 ring-proof/30")}>
              <p className="flex items-center gap-2 text-sm font-semibold text-proof">
                <Check aria-hidden className="h-4 w-4" strokeWidth={3} /> Postwise draft
              </p>
              <p className="mt-3 text-[15px] leading-7 text-ink-2">
                <span className="hl-supported">Our nightly report job went from 41 minutes to 6</span> after one index. I nearly added a cache first. Lesson: check the query plan before adding moving parts.
              </p>
              <ul className="mt-4 space-y-1.5 text-xs text-muted">
                <li>• Number matches your own source (with evidence)</li>
                <li>• Written in your voice, checked against your profile</li>
                <li>• You approve it before anything posts</li>
              </ul>
            </div>
          </div>
        </section>

        <section id="how" className="scroll-mt-16 border-y border-line bg-card/60 py-16">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="text-center font-display text-3xl font-semibold text-ink">How it works</h2>
            <ol className="stagger mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s, i) => {
                const Icon = s.icon;
                return (
                  <li key={s.title} className={cx(surface, "lift p-5")}>
                    <div className="flex items-center justify-between">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent-ink">
                        <Icon aria-hidden className="h-5 w-5" />
                      </span>
                      <span className="font-display text-3xl font-semibold text-line-strong">{i + 1}</span>
                    </div>
                    <h3 className="mt-4 font-semibold text-ink">{s.title}</h3>
                    <p className="mt-2 text-sm text-ink-2">{s.body}</p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="text-center font-display text-3xl font-semibold text-ink">Built the honest way</h2>
          <div className="stagger mt-10 grid gap-5 sm:grid-cols-2">
            {principles.map((p) => {
              const Icon = p.icon;
              return (
                <div key={p.title} className={cx(surface, "flex gap-4 p-6")}>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-proof-soft text-proof">
                    <Icon aria-hidden className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-semibold text-ink">{p.title}</h3>
                    <p className="mt-1.5 text-sm text-ink-2">{p.body}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section id="pricing" className="scroll-mt-16 border-t border-line bg-card/60 py-16">
          {beta ? (
          <div className="mx-auto max-w-4xl px-6">
            <div className="text-center">
              <Badge color="green">Beta</Badge>
              <h2 className="mt-3 font-display text-3xl font-semibold text-ink">Free during beta</h2>
              <p className="mx-auto mt-2 max-w-xl text-sm text-muted">Every feature is unlocked for everyone while Postwise is in beta. No card, no trial clock. You&apos;ll get plenty of notice before any paid plans start.</p>
            </div>
            <div className={cx(surface, "mt-8 p-6 ring-2 ring-accent sm:p-8")}>
              <BetaIncluded />
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
                <p className="text-sm text-ink-2">Same rules as always: you approve every post, and nothing goes out on its own.</p>
                <ButtonLink href="/login">Join the free beta</ButtonLink>
              </div>
            </div>
          </div>
          ) : (
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="text-center font-display text-3xl font-semibold text-ink">Simple pricing</h2>
            <p className="mt-2 text-center text-sm text-muted">Billed in Naira through Paystack. Prices shown in USD for reference.</p>
            <div className="mt-10 grid items-start gap-5 md:grid-cols-3">
              {(Object.keys(PLANS) as PlanId[]).map((id) => {
                const p = PLANS[id];
                const hot = id === "creator";
                return (
                  <div key={id} className={cx(surface, "relative p-6", hot && "ring-2 ring-accent md:-translate-y-2")}>
                    {hot && (
                      <span className="absolute -top-3 left-6">
                        <Badge color="accent" className="bg-accent text-on-accent">
                          Most popular
                        </Badge>
                      </span>
                    )}
                    <h3 className="font-semibold text-ink">{p.label}</h3>
                    <p className="mt-2 font-display text-4xl font-semibold text-ink">
                      ${p.priceUsd}
                      <span className="font-sans text-sm font-normal text-muted">/mo</span>
                    </p>
                    <ul className="mt-4 space-y-2 text-sm text-ink-2">
                      {p.features.map((f) => (
                        <li key={f} className="flex gap-2">
                          <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-proof" strokeWidth={2.5} />
                          {f}
                        </li>
                      ))}
                    </ul>
                    <ButtonLink href="/login" variant={hot ? "primary" : "secondary"} className="mt-6 w-full">
                      {id === "free" ? "Start free" : `Choose ${p.label}`}
                    </ButtonLink>
                  </div>
                );
              })}
            </div>
          </div>
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
