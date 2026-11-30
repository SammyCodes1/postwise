import { LegalPage } from "@/components/legal";

export const metadata = { title: "Terms of Service" };

export default function Terms() {
  return (
    <LegalPage title="Terms of Service">
      <p>By using Postwise you agree to these terms.</p>
      <h2>What Postwise is</h2>
      <p>
        Postwise is a writing, fact-checking and scheduling co-pilot. You review and approve every post. Postwise publishes only posts you approved, at the time you chose, using LinkedIn&apos;s official API with your permission.
      </p>
      <h2>Your responsibilities</h2>
      <ul>
        <li>You are responsible for what you publish. Fact-checks help but are not a guarantee.</li>
        <li>Follow LinkedIn&apos;s User Agreement and Professional Community Policies.</li>
        <li>Only upload content you have the right to use.</li>
      </ul>
      <h2>Not allowed</h2>
      <ul>
        <li>Using Postwise to spam, mislead, impersonate, or run engagement pods.</li>
        <li>Attempting to bypass daily caps, approvals or safety pauses.</li>
      </ul>
      <h2>Not affiliated with LinkedIn</h2>
      <p>Postwise is independent and is not endorsed by LinkedIn. &quot;Fact-checked&quot; means checked against your own sources, not verified by LinkedIn.</p>
      <h2>Billing</h2>
      <p>Paid plans renew monthly through Paystack until cancelled. Cancel anytime from Settings; your plan stays active until the end of the paid period.</p>
    </LegalPage>
  );
}
