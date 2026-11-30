import { SiteFooter, SiteHeader } from "@/components/site";
import { ButtonLink, Badge } from "@/components/ui";
import { PLANS, type PlanId } from "@/lib/plans";

const steps = [
  { n: "1", title: "Teach it your voice", body: "Paste a few of your past posts. Postwise builds a style card: hooks, sentence length, emoji habits, words you never use." },
  { n: "2", title: "Add your proof", body: "Connect GitHub (public repos), upload your resume and certificates, or write a brag list. Every fact keeps its evidence." },
  { n: "3", title: "Get fact-checked drafts", body: "Daily ideas rotate across your pillars and formats with no repeats inside 14 days. Every claim is checked against your sources." },
  { n: "4", title: "You approve, you pick the time", body: "Nothing goes out without your Approve click. Publish now, schedule a time you choose, or copy and post it yourself." },
];

const principles = [
  { title: "Official LinkedIn sign-in only", body: "We use LinkedIn's own OAuth. We never ask for your LinkedIn password, never use cookies, never scrape." },
  { title: "Human in the loop, always", body: "Every post is reviewed and approved by you. No autopilot, no auto-comments, no auto-DMs, no bulk invites. Ever." },
  { title: "No invented achievements", body: "Numbers, dates, repos and certs must match your sources. Contradicted claims block the post until you fix them." },
  { title: "Safety first", body: "Daily caps (1 by default), a Pause everything switch, automatic pause on API errors, and a full audit trail." },
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="mx-auto max-w-6xl px-6 pb-16 pt-20 text-center">
          <Badge color="blue">Fact-checked against your own sources</Badge>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
            LinkedIn posts in your voice. Every claim backed by proof.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-600">
            Postwise is an AI writing co-pilot that drafts, fact-checks and schedules your LinkedIn posts. You approve every single one.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/login" className="px-6 py-3 text-base">
              Start free
            </ButtonLink>
            <ButtonLink href="/#how" variant="secondary" className="px-6 py-3 text-base">
              See how it works
            </ButtonLink>
          </div>
          <div className="mx-auto mt-14 max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">Review queue · Build log</p>
              <Badge color="green">Fact-check passed</Badge>
            </div>
            <p className="mt-4 font-medium text-slate-900">I rewrote our scheduler three times this month.</p>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              <mark className="rounded bg-emerald-100 px-1">The first version ran on a daily cron</mark> and missed half the slots.{" "}
              <mark className="rounded bg-emerald-100 px-1">The repo is public on GitHub</mark>. Here&apos;s what I learned about queues…
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded border border-slate-200 px-2 py-1 text-slate-600">Evidence: github:you/scheduler · README</span>
              <span className="rounded border border-slate-200 px-2 py-1 text-slate-600">Scheduled by you: Tue 08:30 WAT</span>
            </div>
          </div>
        </section>

        <section id="how" className="border-y border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="text-center text-2xl font-semibold text-slate-900">How it works</h2>
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s) => (
                <div key={s.n} className="rounded-xl border border-slate-200 p-5">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-indigo-600 text-sm font-semibold text-white">{s.n}</span>
                  <h3 className="mt-4 font-semibold text-slate-900">{s.title}</h3>
                  <p className="mt-2 text-sm text-slate-600">{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="text-center text-2xl font-semibold text-slate-900">Built the honest way</h2>
          <div className="mt-10 grid gap-6 sm:grid-cols-2">
            {principles.map((p) => (
              <div key={p.title} className="rounded-xl border border-slate-200 bg-white p-6">
                <h3 className="font-semibold text-slate-900">{p.title}</h3>
                <p className="mt-2 text-sm text-slate-600">{p.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="pricing" className="border-t border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="text-center text-2xl font-semibold text-slate-900">Simple pricing</h2>
            <p className="mt-2 text-center text-sm text-slate-500">Billed in Naira through Paystack. Prices shown in USD for reference.</p>
            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {(Object.keys(PLANS) as PlanId[]).map((id) => {
                const p = PLANS[id];
                return (
                  <div key={id} className={`rounded-xl border p-6 ${id === "creator" ? "border-indigo-500 ring-1 ring-indigo-500" : "border-slate-200"}`}>
                    <h3 className="font-semibold text-slate-900">{p.label}</h3>
                    <p className="mt-2 text-3xl font-semibold text-slate-900">
                      ${p.priceUsd}
                      <span className="text-sm font-normal text-slate-500">/mo</span>
                    </p>
                    <ul className="mt-4 space-y-2 text-sm text-slate-600">
                      {p.features.map((f) => (
                        <li key={f}>✓ {f}</li>
                      ))}
                    </ul>
                    <ButtonLink href="/login" variant={id === "creator" ? "primary" : "secondary"} className="mt-6 w-full">
                      {id === "free" ? "Start free" : `Choose ${p.label}`}
                    </ButtonLink>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
