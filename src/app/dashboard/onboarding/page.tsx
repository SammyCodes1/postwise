import Link from "next/link";
import { SubmitButton } from "@/components/client";
import { btn, Card, FlashMessages, PageHeader } from "@/components/ui";
import { flash } from "@/lib/page";
import { giveConsent } from "./actions";

export const metadata = { title: "Welcome" };

export default async function Onboarding({ searchParams }: PageProps<"/dashboard/onboarding">) {
  const f = flash(await searchParams);
  return (
    <>
      <PageHeader title="Welcome to Postwise" description="Before we start, here's exactly what we do with your data." />
      <FlashMessages {...f} />
      <Card>
        <ul className="space-y-3 text-sm text-slate-700">
          <li>
            ✍️ <strong>Your writing stays yours.</strong> Sample posts, drafts and brag lists are used only to write and fact-check your posts.
          </li>
          <li>
            🔎 <strong>Sources:</strong> if you add GitHub, we read public repo data through GitHub&apos;s API. Resumes and certificates are stored privately and only you can access them.
          </li>
          <li>
            ✅ <strong>You approve every post.</strong> Postwise never posts, comments, DMs or invites on its own. Scheduled posts go out only at the time you picked.
          </li>
          <li>
            🔐 <strong>LinkedIn access is optional and separate.</strong> If you connect it, we store an encrypted token and can only create posts you approved. You can disconnect anytime.
          </li>
          <li>
            🧹 <strong>Pasted comments are deleted after 48 hours.</strong> Export or delete everything from Settings.
          </li>
          <li>
            🤖 <strong>AI:</strong> drafting and checks use Google&apos;s Gemini API (paid tier).
          </li>
        </ul>
        <form action={giveConsent} className="mt-6 space-y-4">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="agree" className="mt-1" />
            <span>
              I&apos;ve read and agree to the{" "}
              <Link href="/terms" className="underline" target="_blank">
                Terms
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className="underline" target="_blank">
                Privacy Policy
              </Link>
              .
            </span>
          </label>
          <SubmitButton className={btn.primary}>Continue</SubmitButton>
        </form>
      </Card>
    </>
  );
}
