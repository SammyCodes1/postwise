import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { reconnectReminderDue } from "@/lib/safety";
import { buildWeeklyReport } from "@/lib/services/reports";
import { createAdminClient } from "@/lib/supabase/admin";

// Daily housekeeping: reconnect reminders (day 50/57), expiry holds, weekly
// reports (Mondays), 48h purge of pasted comments.
export async function POST(req: Request) {
  const auth = cronAuthorized(req);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  const admin = createAdminClient();
  const now = new Date();
  const out = { reminders: 0, expired: 0, reports: 0, purged: 0 };

  const { data: conns } = await admin
    .from("linkedin_connections")
    .select("id, user_id, connected_at, token_expires_at, reminder_50_sent_at, reminder_57_sent_at, status")
    .eq("app", "share")
    .in("status", ["active", "expiring"]);
  for (const c of conns ?? []) {
    const due = reconnectReminderDue(c, now);
    if (!due) continue;
    const { data: prof } = await admin.from("profiles").select("email").eq("id", c.user_id).single();
    if (due === "expired") {
      await admin.from("linkedin_connections").update({ status: "revoked", last_error: "Token expired (60 days). Reconnect to resume." }).eq("id", c.id);
      await admin.from("drafts").update({ status: "approved", scheduled_for: null, last_error: "Held: LinkedIn connection expired" }).eq("user_id", c.user_id).eq("status", "scheduled");
      await admin.from("safety_events").insert({ user_id: c.user_id, type: "token_expired", detail: "LinkedIn token expired; scheduled posts held", action_taken: "paused" });
      out.expired++;
      continue;
    }
    await admin
      .from("linkedin_connections")
      .update(due === "day50" ? { reminder_50_sent_at: now.toISOString(), status: "expiring" } : { reminder_57_sent_at: now.toISOString(), status: "expiring" })
      .eq("id", c.id);
    await admin.from("safety_events").insert({ user_id: c.user_id, type: "token_expiring", detail: `Reconnect reminder (${due})`, action_taken: "notified" });
    if (prof?.email) {
      await sendEmail(
        prof.email,
        "Reconnect LinkedIn to keep your scheduled posts going",
        `<p>Your LinkedIn connection in Postwise expires soon (LinkedIn tokens last 60 days).</p><p><a href="${env.appUrl()}/dashboard/settings#linkedin">Reconnect in one click</a>. If you're still signed in to LinkedIn, it takes a second.</p>`,
      );
    }
    out.reminders++;
  }

  // Weekly reports on Mondays (UTC) for the previous week
  if (now.getUTCDay() === 1) {
    const lastWeek = new Date(now.getTime() - 3 * 86_400_000);
    const { data: active } = await admin.from("publications").select("user_id").gte("published_at", new Date(now.getTime() - 8 * 86_400_000).toISOString());
    for (const uid of Array.from(new Set((active ?? []).map((r) => r.user_id as string)))) {
      const { data: prof } = await admin.from("profiles").select("timezone, email").eq("id", uid).single();
      const m = await buildWeeklyReport(admin, uid, prof?.timezone ?? "Africa/Lagos", lastWeek);
      if (prof?.email) {
        const sent = await sendEmail(prof.email, `Your week on LinkedIn: ${m.posts} posts, ${m.impressions.toLocaleString()} impressions`, `<p>Your weekly report is ready.</p><p><a href="${env.appUrl()}/dashboard/analytics#report">Open it in Postwise</a></p>`);
        if (sent) await admin.from("weekly_reports").update({ delivered_via: "email" }).eq("user_id", uid).eq("week_start", m.weekStart);
      }
      out.reports++;
    }
  }

  const { data: purged } = await admin.rpc("purge_expired_comment_assists");
  out.purged = typeof purged === "number" ? purged : 0;
  return NextResponse.json(out);
}
