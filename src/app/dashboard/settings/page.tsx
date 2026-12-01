import { CreditCard, Database, Palette, Server, ShieldAlert, UserRound, Send as LinkedinIcon } from "lucide-react";
import { SubmitButton } from "@/components/client";
import { Badge, btn, Card, Field, FlashMessages, input, Notice, PageHeader } from "@/components/ui";
import { configStatus } from "@/lib/env";
import { ThemeSelect } from "@/components/theme";
import { LinkedInProfileCard } from "@/components/linkedin-profile-card";
import { flash } from "@/lib/page";
import { getLinkedInProfile, type StoredLinkedInProfile } from "@/lib/services/profile";
import { isFreeBeta, PLANS, planOf, type PlanId } from "@/lib/plans";
import { BetaIncluded } from "@/components/beta";
import { getAppSession } from "@/lib/session";
import { formatInTz } from "@/lib/time";
import type { Connection } from "@/lib/types";
import { confirmAccountOk, deleteAccount, disconnectLinkedIn, manageSubscription, setPaused, startCheckout, startLinkedInConnect, updateProfile } from "./actions";

export const metadata = { title: "Settings" };

const CONFIG_LABELS: Record<string, string> = {
  supabase: "Supabase (database & login)",
  serviceRole: "Supabase service role (server jobs)",
  linkedin: "LinkedIn publishing app + token key",
  ai: "OpenAI (AI)",
  paystack: "Paystack (billing)",
  email: "Email (Resend)",
  cron: "Scheduler secret (CRON_SECRET)",
};

const SECTIONS = [
  ["profile-card", "Profile"],
  ["linkedin-profile-section", "LinkedIn profile"],
  ["appearance", "Appearance"],
  ["linkedin", "Publishing"],
  ["safety", "Safety"],
  ["billing", "Plan & billing"],
  ["data", "Your data"],
  ["config", "Server config"],
] as const;

export default async function SettingsPage({ searchParams }: PageProps<"/dashboard/settings">) {
  const f = flash(await searchParams);
  const s = await getAppSession();
  const cfg = configStatus();
  let conn: Connection | null = null;
  let sub: { plan: string; status: string; current_period_end: string | null } | null = null;
  let events: { type: string; detail: string | null; created_at: string }[] = [];
  let liProfile: StoredLinkedInProfile | null = null;
  if (s.mode === "live") {
    const [c, sb, ev, li] = await Promise.all([
      s.supabase.from("linkedin_connections").select("id, app, person_urn, scopes, token_expires_at, status, last_error, consecutive_failures, connected_at").eq("user_id", s.user.id).eq("app", "share").maybeSingle(),
      s.supabase.from("subscriptions").select("plan, status, current_period_end").eq("user_id", s.user.id).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
      s.supabase.from("safety_events").select("type, detail, created_at").eq("user_id", s.user.id).order("created_at", { ascending: false }).limit(8),
      getLinkedInProfile(s.supabase, s.user.id),
    ]);
    liProfile = li;
    conn = c.data as Connection | null;
    sub = sb.data;
    events = ev.data ?? [];
  }
  const profile = s.mode === "live" ? s.profile : null;
  const tz = profile?.timezone ?? "Africa/Lagos";
  const beta = isFreeBeta();
  const plan = planOf(profile?.plan, beta);

  return (
    <>
      <PageHeader eyebrow="Account" title="Settings" />
      <FlashMessages {...f} />
      <div className="grid gap-6 lg:grid-cols-[190px_minmax(0,1fr)]">
      <nav aria-label="Settings sections" className="lg:sticky lg:top-20 lg:self-start">
        <ul className="flex gap-1 overflow-x-auto text-sm lg:flex-col">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="block whitespace-nowrap rounded-lg px-3 py-1.5 font-medium text-muted transition hover:bg-paper-2 hover:text-ink">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 space-y-4 [&>*]:scroll-mt-20">
        <div id="profile-card">
        <Card icon={<UserRound />} title="Profile">
          <form action={updateProfile} className="space-y-3">
            <Field label="Display name">
              <input name="display_name" className={input} defaultValue={profile?.display_name ?? ""} />
            </Field>
            <Field label="Timezone" hint="IANA name, e.g. Africa/Lagos. All times are shown in this zone.">
              <input name="timezone" className={input} defaultValue={tz} />
            </Field>
            <Field label="Daily post cap" hint={`Default 1. Your plan allows up to ${plan.maxDailyPosts}.`}>
              <input type="number" name="daily_post_cap" min={1} max={plan.maxDailyPosts} defaultValue={profile?.daily_post_cap ?? 1} className={`${input} w-24`} />
            </Field>
            <SubmitButton className={btn.primary}>Save</SubmitButton>
          </form>
        </Card>
        </div>
        <div id="linkedin-profile-section">
          <LinkedInProfileCard profile={liProfile} back="/dashboard/settings" preview={s.mode === "preview"} />
        </div>

        <Card id="appearance" icon={<Palette />} title="Appearance" description="System follows your device's light or dark setting. Saved on this device only.">
          <ThemeSelect />
          <p className="mt-3 text-xs text-muted">Animations are turned off automatically if your device asks for reduced motion.</p>
        </Card>

        <div id="linkedin">
          <Card icon={<LinkedinIcon />} title="LinkedIn publishing" description="Optional. Lets Postwise publish posts you approved, at the time you chose, using LinkedIn's official API (Share on LinkedIn).">
            {conn ? (
              <div className="space-y-3 text-sm">
                <p>
                  Status:{" "}
                  <Badge color={conn.status === "active" ? "green" : conn.status === "expiring" ? "amber" : "red"}>{conn.status}</Badge>
                </p>
                <p className="text-ink-2">
                  Connected {formatInTz(conn.connected_at, tz)}. Token expires {formatInTz(conn.token_expires_at, tz)} (LinkedIn tokens last 60 days; we remind you at day 50 and 57).
                </p>
                <p className="text-ink-2">Permissions: {conn.scopes.join(", ")}</p>
                {conn.last_error && <Notice kind="warning">{conn.last_error}</Notice>}
                <div className="flex flex-wrap gap-2">
                  <form action={startLinkedInConnect}>
                    <input type="hidden" name="consent" value="on" />
                    <SubmitButton className={btn.linkedin}>Reconnect</SubmitButton>
                  </form>
                  <form action={disconnectLinkedIn}>
                    <SubmitButton className={btn.secondary} confirm="Disconnect LinkedIn? Scheduled posts go back to Approved.">
                      Disconnect & revoke
                    </SubmitButton>
                  </form>
                </div>
              </div>
            ) : (
              <form action={startLinkedInConnect} className="space-y-3 text-sm">
                <ul className="list-disc space-y-1 pl-5 text-ink-2">
                  <li>We request: openid, profile, w_member_social (create posts as you).</li>
                  <li>We only publish posts you approved, at the time you picked. Never comments, DMs, likes or invites.</li>
                  <li>Your token is encrypted (AES-256-GCM). Disconnect anytime and we revoke it.</li>
                  <li>Default cap: 1 post a day. Errors from LinkedIn pause everything automatically.</li>
                </ul>
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="consent" className="mt-0.5" />
                  <span>I consent to Postwise creating LinkedIn posts that I approve, as described above.</span>
                </label>
                <SubmitButton className={btn.linkedin}>Connect LinkedIn</SubmitButton>
                {!cfg.linkedin && <p className="text-xs text-warn">Not configured on this server yet.</p>}
              </form>
            )}
          </Card>
        </div>

        <div id="safety">
          <Card icon={<ShieldAlert />} title="Safety" description="A kill switch for everything, plus a weekly check-in. LinkedIn errors (401/403, repeated failures) pause your account automatically.">
            <div className="space-y-4 text-sm">
              {profile?.paused ? (
                <form action={setPaused}>
                  <input type="hidden" name="paused" value="0" />
                  <Notice kind="error">Paused: {profile.paused_reason}</Notice>
                  <SubmitButton className={`${btn.primary} mt-3`}>Resume publishing</SubmitButton>
                </form>
              ) : (
                <form action={setPaused} className="flex flex-wrap gap-2">
                  <input type="hidden" name="paused" value="1" />
                  <input name="reason" className={`${input} max-w-xs`} placeholder="Reason (optional)" />
                  <SubmitButton className={btn.danger} confirm="Pause everything? Scheduled posts will be held.">
                    Pause everything
                  </SubmitButton>
                </form>
              )}
              <form action={confirmAccountOk} className="flex flex-wrap items-center gap-3">
                <span className="text-ink-2">
                  My LinkedIn account is working normally (no restriction or verification notices).{" "}
                  {profile?.account_ok_confirmed_at && <span className="text-muted">Last confirmed {formatInTz(profile.account_ok_confirmed_at, tz)}</span>}
                </span>
                <SubmitButton className={btn.secondary}>Confirm</SubmitButton>
              </form>
              {events.length > 0 && (
                <div>
                  <p className="font-medium text-ink">Recent safety events</p>
                  <ul className="mt-1 space-y-1 text-xs text-ink-2">
                    {events.map((e, i) => (
                      <li key={i}>
                        {formatInTz(e.created_at, tz)} · <strong>{e.type}</strong> {e.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Card>
        </div>

        <div id="billing">
          {beta ? (
          <Card icon={<CreditCard />} title="Plan & billing" actions={<Badge color="green">Free beta</Badge>}>
            <p className="mb-4 text-sm text-ink-2">
              <strong className="text-ink">You&apos;re on the free beta, everything is unlocked.</strong> No card, no charge. A few fair-use caps keep AI costs sane while we&apos;re in beta.
            </p>
            <BetaIncluded compact />
          </Card>
          ) : (
          <Card icon={<CreditCard />} title="Plan & billing" description="Paystack subscriptions, billed in Naira.">
            <p className="mb-3 text-sm">
              Current plan: <Badge color="blue">{plan.label}</Badge> {sub && <span className="text-muted">({sub.status}{sub.current_period_end ? `, renews ${formatInTz(sub.current_period_end, tz, { timeStyle: undefined })}` : ""})</span>}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["creator", "pro"] as PlanId[]).map((id) => (
                <form key={id} action={startCheckout} className="rounded-lg border border-line p-3 text-sm">
                  <input type="hidden" name="plan" value={id} />
                  <p className="font-medium">
                    {PLANS[id].label} · ${PLANS[id].priceUsd}/mo
                  </p>
                  <ul className="my-2 space-y-0.5 text-xs text-ink-2">
                    {PLANS[id].features.slice(0, 3).map((x) => (
                      <li key={x}>✓ {x}</li>
                    ))}
                  </ul>
                  <SubmitButton className={btn.primary} pendingText="Opening Paystack…">
                    {profile?.plan === id ? "Current plan" : `Choose ${PLANS[id].label}`}
                  </SubmitButton>
                </form>
              ))}
            </div>
          </Card>
          )}
            {sub?.status === "active" && (
              <form action={manageSubscription} className="mt-3">
                <SubmitButton className={btn.secondary}>Manage or cancel subscription</SubmitButton>
              </form>
            )}
        </div>

        <Card id="data" icon={<Database />} title="Your data" description="Export everything we store about you, or delete it all.">
          <div className="space-y-4 text-sm">
            <a href="/api/account/export" className={btn.secondary}>
              Download my data (JSON)
            </a>
            <form id="danger" action={deleteAccount} className="space-y-2 rounded-lg border border-bad/25 p-3">
              <p className="font-medium text-bad">Delete account</p>
              <p className="text-ink-2">Revokes LinkedIn access, deletes your files and every row of your data. This can&apos;t be undone.</p>
              <input name="confirm" className={`${input} max-w-xs`} placeholder="Type DELETE" />
              <SubmitButton className={btn.danger} confirm="Delete your account permanently?">
                Delete my account
              </SubmitButton>
            </form>
          </div>
        </Card>

        <Card id="config" icon={<Server />} title="Server configuration" description="Which integrations are configured on this deployment (values are never shown).">
          <ul className="space-y-1 text-sm">
            {Object.entries(cfg).map(([k, v]) => (
              <li key={k} className="flex items-center justify-between">
                <span>{CONFIG_LABELS[k] ?? k}</span>
                <Badge color={v ? "green" : "gray"}>{v ? "configured" : "not configured"}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      </div>
    </>
  );
}
