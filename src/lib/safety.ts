// API-health kill switch (plan §1.7, §7): stop on 401/403 or a revoked token,
// back off on 429, stop if posting fails twice.

export type SafetyDecision = {
  draftStatus: "published" | "scheduled" | "failed";
  pauseUser: boolean;
  connectionStatus?: "active" | "revoked" | "error";
  eventType?: "api_401" | "api_403" | "api_429" | "publish_fail";
  action?: "paused" | "backoff" | "notified";
  retryAt?: Date;
  message: string;
};

export const MAX_CONSECUTIVE_FAILURES = 2;
export const BACKOFF_MINUTES = 30;

export function decideAfterPublish(
  result: { ok: true } | { ok: false; status: number; message: string },
  consecutiveFailures: number,
  now: Date = new Date(),
): SafetyDecision {
  if (result.ok) return { draftStatus: "published", pauseUser: false, connectionStatus: "active", message: "Published" };
  const { status, message } = result;
  if (status === 401) {
    return { draftStatus: "failed", pauseUser: true, connectionStatus: "revoked", eventType: "api_401", action: "paused", message: `LinkedIn rejected the token (401). Reconnect to resume. ${message}` };
  }
  if (status === 403) {
    return { draftStatus: "failed", pauseUser: true, connectionStatus: "error", eventType: "api_403", action: "paused", message: `LinkedIn refused the request (403). Everything is paused. ${message}` };
  }
  if (status === 429) {
    return {
      draftStatus: "scheduled",
      pauseUser: false,
      eventType: "api_429",
      action: "backoff",
      retryAt: new Date(now.getTime() + BACKOFF_MINUTES * 60_000),
      message: `Rate limited (429). Retrying in ${BACKOFF_MINUTES} minutes.`,
    };
  }
  const failures = consecutiveFailures + 1;
  const pause = failures >= MAX_CONSECUTIVE_FAILURES;
  return {
    draftStatus: "failed",
    pauseUser: pause,
    connectionStatus: pause ? "error" : "active",
    eventType: "publish_fail",
    action: pause ? "paused" : "notified",
    message: pause ? `Publishing failed ${failures} times in a row; everything is paused. ${message}` : `Publishing failed (${status}). ${message}`,
  };
}

/** Day-50 / day-57 reconnect reminders (tokens last 60 days, plan §1.5). */
export function reconnectReminderDue(
  conn: { connected_at: string; token_expires_at: string; reminder_50_sent_at: string | null; reminder_57_sent_at: string | null },
  now: Date = new Date(),
): "day50" | "day57" | "expired" | null {
  const expires = new Date(conn.token_expires_at).getTime();
  if (now.getTime() >= expires) return "expired";
  const daysLeft = (expires - now.getTime()) / 86_400_000;
  if (daysLeft <= 3 && !conn.reminder_57_sent_at) return "day57";
  if (daysLeft <= 10 && !conn.reminder_50_sent_at) return "day50";
  return null;
}
