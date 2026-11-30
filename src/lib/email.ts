import "server-only";
import { configured, env } from "./env";

/** Send a transactional email through Resend if configured; otherwise no-op. */
export async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  if (!configured.email() || !to) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.resendKey()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.emailFrom(), to, subject, html }),
  });
  return res.ok;
}
