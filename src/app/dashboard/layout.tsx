import Link from "next/link";
import { SideNav } from "@/components/nav";
import { CommandPalette, PaletteTrigger, type PaletteData } from "@/components/command-palette";
import { Sparkles } from "lucide-react";
import { ThemeToggle } from "@/components/theme";
import { btn, Logo, Notice } from "@/components/ui";
import { sampleList } from "@/lib/sample";
import { getAppSession } from "@/lib/session";
import { reconnectReminderDue } from "@/lib/safety";
import { nowMs } from "@/lib/time";
import { isFreeBeta } from "@/lib/plans";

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

  let reviewCount = 0;
  const palette: PaletteData = { drafts: [], sources: [] };
  if (s.mode === "live") {
    const [{ count }, { data: recent }, { data: srcs }] = await Promise.all([
      s.supabase.from("drafts").select("id", { count: "exact", head: true }).eq("user_id", s.user.id).in("status", ["drafted", "needs_proof", "ready"]),
      s.supabase.from("drafts").select("id, hook, body, status").eq("user_id", s.user.id).neq("status", "rejected").order("updated_at", { ascending: false }).limit(40),
      s.supabase.from("sources").select("id, title").eq("user_id", s.user.id).order("created_at", { ascending: false }).limit(30),
    ]);
    reviewCount = count ?? 0;
    palette.drafts = (recent ?? []).map((d) => ({ id: d.id, label: d.hook || d.body.slice(0, 80), status: d.status }));
    palette.sources = (srcs ?? []).map((x) => ({ id: x.id, label: x.title }));
  } else {
    const list = sampleList(nowMs());
    reviewCount = list.filter((d) => ["drafted", "needs_proof", "ready"].includes(d.status)).length;
    palette.drafts = list.map((d) => ({ id: d.id, label: d.hook, status: d.status }));
  }
  const name = s.mode === "live" ? (s.profile.display_name ?? s.user.email ?? "You") : "Preview";

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[236px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2">
        Skip to content
      </a>
      <div className="border-b border-line bg-card/50 lg:border-b-0 lg:border-r">
      <aside className="px-4 py-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:py-6">
        <div className="mb-4 flex items-center justify-between lg:mb-7 lg:px-2">
          <Link href="/dashboard" aria-label="Postwise home">
            <Logo />
          </Link>
          <div className="lg:hidden">
            <ThemeToggle compact />
          </div>
        </div>
        <SideNav reviewCount={reviewCount} />
        <div className="mt-auto hidden space-y-3 lg:block">
          <div className="rounded-xl border border-dashed border-line-strong p-3 text-xs text-muted">
            <div className="flex items-center justify-between">
              <span className="font-semibold capitalize text-ink-2">{isFreeBeta() ? "Free beta" : s.mode === "live" ? `${s.profile.plan} plan` : "Preview"}</span>
              <Link href="/dashboard/settings#billing" className="font-semibold text-accent-ink hover:underline">
                Plan
              </Link>
            </div>
            <p className="mt-1">Nothing posts without your approval.</p>
          </div>
        </div>
      </aside>
      </div>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-8">
            <PaletteTrigger />
            <span className="hidden flex-1 md:block" />
            <div className="hidden lg:block">
              <ThemeToggle compact />
            </div>
            <Link href="/dashboard/drafts#topic" className={`${btn.primary} hidden sm:inline-flex`}>
              <Sparkles aria-hidden className="h-4 w-4" /> Draft from a topic
            </Link>
            <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-[#f59e0b] to-[#c93c1f] text-sm font-bold text-white" title={name} aria-hidden>
              {name.slice(0, 1).toUpperCase()}
            </span>
            {s.mode === "live" && (
              <form action="/auth/signout" method="post">
                <button className="text-sm font-medium text-muted hover:text-ink">Sign out</button>
              </form>
            )}
          </div>
        </header>
        <main id="main" className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-8 sm:py-8">
          {banners.length > 0 && <div className="space-y-2">{banners}</div>}
          <div>{children}</div>
        </main>
      </div>
      <CommandPalette data={palette} />
    </div>
  );
}
