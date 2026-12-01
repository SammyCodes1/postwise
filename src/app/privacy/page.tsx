import { LegalPage } from "@/components/legal";

export const metadata = { title: "Privacy Policy" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy Policy">
      <p>This policy explains what Postwise collects, why, and how you control it.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Account data: your name, email and profile photo from LinkedIn sign-in (OpenID Connect scopes openid, profile, email) or your email address.</li>
        <li>Content you give us: sample posts, drafts, brag lists, resume and certificate files, GitHub username, stats you type in or screenshots you upload.</li>
        <li>Public GitHub data for the username you enter (repositories, READMEs, languages, stars) via GitHub&apos;s public API.</li>
        <li>If you import your LinkedIn profile: your headline, About (Summary) and the text of your own past posts, read from the LinkedIn data export you upload (Profile.csv, Shares.csv) or text you paste. The uploaded file itself is not stored.</li>
        <li>If you connect posting: your LinkedIn member ID (Person URN) and an access token, encrypted with AES-256-GCM.</li>
        <li>Pasted comments for the comment co-pilot are deleted automatically after 48 hours.</li>
      </ul>
      <h2>What we never do</h2>
      <ul>
        <li>We never ask for your LinkedIn password, use your browser cookies, scrape LinkedIn, or automate actions in a browser.</li>
        <li>We never send DMs, connection invites or comments on your behalf without your click.</li>
        <li>We don&apos;t sell your data or build audience or lead lists.</li>
      </ul>
      <h2>How we use AI</h2>
      <p>Drafting, topic research (OpenAI web search: we send only the topic you type), fact-checking, profile-fit checks and classification use the OpenAI API (API data is not used for training by default). We send only what is needed for the task.</p>
      <h2>Your controls</h2>
      <ul>
        <li>Export all your data as JSON from Settings.</li>
        <li>Disconnect LinkedIn at any time; we revoke the token and delete our copy.</li>
        <li>Delete your account from Settings; this removes your data and files.</li>
      </ul>
      <h2>Processors</h2>
      <p>Supabase (database, auth, storage), Vercel (hosting), OpenAI (AI API), Paystack (payments) and, if enabled, Resend (email).</p>
      <h2>Contact</h2>
      <p>Questions or requests: add a contact email here before launch.</p>
    </LegalPage>
  );
}
