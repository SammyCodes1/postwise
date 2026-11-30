import Link from "next/link";
import { SubmitButton } from "@/components/client";
import { btn, FlashMessages, input, Logo, Notice } from "@/components/ui";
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
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-8 flex justify-center">
          <Logo className="text-lg" />
        </Link>
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">Log in or create an account</h1>
          <p className="mt-1 text-sm text-slate-500">Use LinkedIn&apos;s official sign-in or a one-time email link. We never ask for your LinkedIn password.</p>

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

            <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
              <span className="h-px flex-1 bg-slate-200" /> or <span className="h-px flex-1 bg-slate-200" />
            </div>

            <form action={signInWithEmail} className="space-y-3">
              <input type="hidden" name="next" value={next} />
              <input name="email" type="email" required placeholder="you@example.com" className={input} autoComplete="email" />
              <label className="flex items-start gap-2 text-xs text-slate-600">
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
          <p className="mt-6 text-xs text-slate-500">
            Signing in with LinkedIn shares only your name, photo and email (scopes: openid, profile, email). Posting permission is a separate, optional step you choose later.
          </p>
        </div>
      </div>
    </main>
  );
}
