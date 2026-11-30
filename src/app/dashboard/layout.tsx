import Link from "next/link";
import { SideNav } from "@/components/nav";
import { Logo, Notice } from "@/components/ui";
import { getAppSession } from "@/lib/session";
import { reconnectReminderDue } from "@/lib/safety";
import { nowMs } from "@/lib/time";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const s = await getAppSession();
  let banners: React.ReactNode[] = [];
  if (s.mode === "preview") {
    banners = [
      <Notice key="preview" kind="warning">
        <strong>Preview mode.</strong> Supabase isn&apos;t configured, so nothing is saved. Follow the README to add your keys.
      </Notice>,
    ];
  } else {
    const { data: conn } = await s.supabase
      .from("linkedin_connections")
      .select("token_expires_at, connected_at, status")
      .eq("user_id", s.user.id)
      .eq("app", "share")
      .maybeSingle();
    if (s.profile.paused) {
      banners.push(
        <Notice key="paused" kind="error">
          <strong>Publishing is paused.</strong> {s.profile.paused_reason ?? ""}{" "}
          <Link href="/dashboard/settings#safety" className="underline">
            Review and resume
          </Link>
        </Notice>,
      );
    }
    if (conn) {
      const due = reconnectReminderDue({ ...conn, reminder_50_sent_at: null, reminder_57_sent_at: null });
      if (due || conn.status === "revoked" || conn.status === "error") {
        banners.push(
          <Notice key="reconnect" kind="warning">
            {due === "expired" || conn.status !== "active" ? "Your LinkedIn connection has expired or was revoked." : "Your LinkedIn connection expires soon (LinkedIn tokens last 60 days)."}{" "}
            <Link href="/dashboard/settings#linkedin" className="underline">
              Reconnect in one click
            </Link>
          </Notice>,
        );
      }
    }
    const okAt = s.profile.account_ok_confirmed_at ? new Date(s.profile.account_ok_confirmed_at).getTime() : 0;
    if (conn && nowMs() - okAt > 7 * 86_400_000) {
      banners.push(
        <Notice key="weekly" kind="info">
          Weekly check: is your LinkedIn account working normally (no restriction or verification notices)?{" "}
          <Link href="/dashboard/settings#safety" className="underline">
            Confirm or pause
          </Link>
        </Notice>,
      );
    }
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">
          <Link href="/dashboard">
            <Logo />
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-slate-500 sm:inline">{s.mode === "live" ? (s.profile.display_name ?? s.user.email) : "Preview"}</span>
            {s.mode === "live" && (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium capitalize text-indigo-700">{s.profile.plan}</span>
            )}
            {s.mode === "live" && (
              <form action="/auth/signout" method="post">
                <button className="text-slate-500 hover:text-slate-900">Sign out</button>
              </form>
            )}
          </div>
        </div>
      </header>
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-6 lg:flex-row">
        <aside className="lg:w-52 lg:shrink-0">
          <SideNav />
        </aside>
        <main className="min-w-0 flex-1 space-y-4">
          {banners.length > 0 && <div className="space-y-2">{banners}</div>}
          <div>{children}</div>
        </main>
      </div>
    </div>
  );
}
