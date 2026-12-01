import Link from "next/link";
import { Check } from "lucide-react";
import { SubmitButton } from "@/components/client";
import { Badge, btn, FlashMessages, input, Logo, Notice } from "@/components/ui";
import { configured } from "@/lib/env";
import { signInWithEmail, signInWithLinkedIn } from "./actions";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const ok = typeof sp.ok === "string" ? sp.ok : undefined;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const next = typeof sp.next === "string" ? sp.next : "/dashboard";
  const ready = configured.supabase();

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <aside className="hero-glow relative hidden flex-col justify-between border-r border-line p-10 lg:flex">
        <Link href="/" aria-label="Postwise home">
          <Logo className="text-lg" />
        </Link>
        <div className="max-w-md">
          <h2 className="font-display text-4xl font-semibold leading-tight text-ink">Every claim, traced to its source.</h2>
          <p className="mt-3 text-ink-2">Postwise only lets a post through when it fits your profile and every fact matches your own proof.</p>
          <div className="rotate3 mt-8 grid" aria-label="Examples of claims and their sources">
            {[
              ["Shipped v2 of the scheduler in March.", "github:you/scheduler · release v2.0.0"],
              ["AWS Certified Solutions Architect.", "certificate.pdf · issued 2025-06-14"],
              ["Cut the nightly job from 41 to 6 minutes.", "brag list · 12 Feb entry"],
            ].map(([claim, src]) => (
              <div key={claim} className="rounded-[14px] border border-line bg-card p-4 shadow-card">
                <p className="text-sm text-ink">
                  <span className="hl-supported">{claim}</span>
                </p>
                <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-muted">{src}</span>
                  <Badge color="green">
                    <Check aria-hidden className="h-3 w-3" strokeWidth={3} /> Supported
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted">Not affiliated with or endorsed by LinkedIn.</p>
      </aside>
      <div className="flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-md animate-rise">
        <Link href="/" className="mb-8 flex justify-center lg:hidden">
          <Logo className="text-lg" />
        </Link>
        <div className="rounded-[18px] border border-line bg-card p-8 shadow-card">
          <h1 className="font-display text-2xl font-semibold text-ink">Log in or create an account</h1>
          <p className="mt-1 text-sm text-muted">Use LinkedIn&apos;s official sign-in or a one-time email link. We never ask for your LinkedIn password.</p>

          <div className="mt-6 space-y-4">
            <FlashMessages ok={ok} error={error} />
            {!ready && (
              <Notice kind="warning">
                <strong>Not configured yet.</strong> Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to <code>.env.local</code> to enable sign-in. You can still{" "}
                <Link className="underline" href="/dashboard">
                  preview the dashboard
                </Link>
                .
              </Notice>
            )}

            <form action={signInWithLinkedIn}>
              <input type="hidden" name="next" value={next} />
              <SubmitButton className={`${btn.linkedin} w-full py-2.5`} pendingText="Redirecting to LinkedIn…">
                <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                  <path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V9h3.56v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0Z" />
                </svg>
                Continue with LinkedIn
              </SubmitButton>
            </form>

            <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-muted">
              <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
            </div>

            <form action={signInWithEmail} className="space-y-3">
              <input type="hidden" name="next" value={next} />
              <input name="email" type="email" required placeholder="you@example.com" className={input} autoComplete="email" />
              <label className="flex items-start gap-2 text-xs text-ink-2">
                <input type="checkbox" name="agree" className="mt-0.5" required />
                <span>
                  I agree to the{" "}
                  <Link href="/terms" className="underline">
                    Terms
                  </Link>{" "}
                  and{" "}
                  <Link href="/privacy" className="underline">
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>
              <SubmitButton className={`${btn.secondary} w-full py-2.5`} pendingText="Sending…">
                Email me a sign-in link
              </SubmitButton>
            </form>
          </div>
          <p className="mt-6 text-xs text-muted">
            Signing in with LinkedIn shares only your name, photo and email (scopes: openid, profile, email). Posting permission is a separate, optional step you choose later.
          </p>
        </div>
      </div>
      </div>
    </main>
  );
}
