"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { randomToken } from "@/lib/crypto";
import { configured, env } from "@/lib/env";
import { attempt, runAndRedirect, str } from "@/lib/flash";
import { buildAuthorizeUrl, SHARE_SCOPES } from "@/lib/linkedin/api";
import { getManageLink, initializeSubscription } from "@/lib/paystack";
import { isFreeBeta, planOf, type PlanId } from "@/lib/plans";
import { deleteUserAccount } from "@/lib/services/account";
import { disconnect } from "@/lib/services/linkedin";
import { requireUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidTimezone } from "@/lib/time";

const P = "/dashboard/settings";

export async function updateProfile(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase, user, profile } = await requireUser();
    const tz = str(fd, "timezone");
    if (!isValidTimezone(tz)) throw new Error("Unknown timezone. Use a name like Africa/Lagos.");
    const cap = Math.max(1, Math.min(planOf(profile.plan).maxDailyPosts, Number(fd.get("daily_post_cap") ?? 1) || 1));
    const { error } = await supabase.from("profiles").update({ display_name: str(fd, "display_name").slice(0, 80) || null, timezone: tz, daily_post_cap: cap }).eq("id", user.id);
    if (error) throw new Error(error.message);
    return "Settings saved.";
  });
}

export async function setPaused(fd: FormData) {
  await runAndRedirect(`${P}#safety`, async () => {
    const { supabase, user } = await requireUser();
    const paused = fd.get("paused") === "1";
    const { error } = await supabase.from("profiles").update({ paused, paused_reason: paused ? str(fd, "reason") || "Paused by you" : null }).eq("id", user.id);
    if (error) throw new Error(error.message);
    if (paused) {
      // Hold scheduled posts so nothing goes out while paused
      const { data } = await supabase.from("drafts").select("id").eq("user_id", user.id).eq("status", "scheduled");
      for (const d of data ?? []) await supabase.from("drafts").update({ status: "approved" }).eq("id", d.id);
    }
    await supabase.from("audit_log").insert({ user_id: user.id, actor: "user", action: paused ? "safety.paused" : "safety.resumed", target: null });
    return paused ? "Everything is paused. Scheduled posts were moved back to Approved." : "Resumed. Re-schedule any held posts.";
  });
}

export async function confirmAccountOk() {
  await runAndRedirect(`${P}#safety`, async () => {
    const { supabase, user } = await requireUser();
    await supabase.from("profiles").update({ account_ok_confirmed_at: new Date().toISOString() }).eq("id", user.id);
    return "Thanks. We'll ask again next week.";
  });
}

export async function startLinkedInConnect(fd: FormData) {
  if (fd.get("consent") !== "on") redirect(`${P}?error=${encodeURIComponent("Please tick the consent box first.")}#linkedin`);
  if (!configured.linkedin()) redirect(`${P}?error=${encodeURIComponent("LinkedIn isn't configured yet (LINKEDIN_CLIENT_ID / SECRET / TOKEN_ENCRYPTION_KEY).")}#linkedin`);
  await requireUser();
  const state = randomToken();
  const jar = await cookies();
  jar.set("li_oauth_state", state, { httpOnly: true, secure: env.appUrl().startsWith("https://"), sameSite: "lax", maxAge: 600, path: "/" });
  redirect(buildAuthorizeUrl({ clientId: env.linkedinClientId(), redirectUri: `${env.appUrl()}/api/linkedin/callback`, state, scopes: SHARE_SCOPES }));
}

export async function disconnectLinkedIn() {
  await runAndRedirect(`${P}#linkedin`, async () => {
    const { user } = await requireUser();
    await disconnect(createAdminClient(), user.id);
    return "Disconnected. We revoked the token and deleted our copy.";
  });
}

export async function startCheckout(fd: FormData) {
  const url = await attempt(`${P}#billing`, async () => {
    const { user, profile } = await requireUser();
    if (isFreeBeta()) throw new Error("Postwise is free during the beta, so there's nothing to buy yet.");
    if (!configured.paystack()) throw new Error("Billing isn't configured yet (PAYSTACK_SECRET_KEY).");
    const plan = str(fd, "plan") as PlanId;
    const planCode = plan === "pro" ? env.paystackPlanPro() : plan === "creator" ? env.paystackPlanCreator() : "";
    if (!planCode) throw new Error("That plan isn't set up in Paystack yet.");
    const email = profile.email ?? user.email;
    if (!email) throw new Error("Add an email to your account first.");
    const r = await initializeSubscription({ secret: env.paystackSecret(), email, planCode, callbackUrl: `${env.appUrl()}${P}?ok=${encodeURIComponent("Payment received. Your plan updates in a few seconds.")}#billing`, userId: user.id, plan });
    return r.authorization_url;
  });
  redirect(url);
}

export async function manageSubscription() {
  const url = await attempt(`${P}#billing`, async () => {
    const { supabase, user } = await requireUser();
    const { data } = await supabase.from("subscriptions").select("provider_ref").eq("user_id", user.id).eq("status", "active").order("updated_at", { ascending: false }).limit(1).maybeSingle();
    if (!data?.provider_ref) throw new Error("No active subscription found.");
    if (!configured.paystack()) throw new Error("Billing isn't configured yet (PAYSTACK_SECRET_KEY).");
    const link = await getManageLink(env.paystackSecret(), data.provider_ref);
    if (!link) throw new Error("Couldn't get a management link from Paystack.");
    return link;
  });
  redirect(url);
}

export async function deleteAccount(fd: FormData) {
  if (str(fd, "confirm") !== "DELETE") redirect(`${P}?error=${encodeURIComponent('Type DELETE to confirm.')}#danger`);
  await attempt(`${P}#danger`, async () => {
    const { supabase, user } = await requireUser();
    await deleteUserAccount(createAdminClient(), user.id);
    await supabase.auth.signOut();
  });
  redirect("/?deleted=1");
}
