import { NextResponse } from "next/server";
import { configured, env } from "@/lib/env";
import { mapPaystackEvent, verifyPaystackSignature, type PaystackEvent } from "@/lib/paystack";
import { basePlan } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";

// Paystack webhook: verify HMAC-SHA512 signature, then update subscription + plan.
export async function POST(req: Request) {
  if (!configured.paystack() || !configured.serviceRole()) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const raw = await req.text();
  if (!verifyPaystackSignature(raw, req.headers.get("x-paystack-signature"), env.paystackSecret())) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  let evt: PaystackEvent;
  try {
    evt = JSON.parse(raw) as PaystackEvent;
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const upd = mapPaystackEvent(evt, { creator: env.paystackPlanCreator(), pro: env.paystackPlanPro() });
  if (!upd) return NextResponse.json({ ignored: evt.event });

  const admin = createAdminClient();
  let userId = upd.userId;
  if (!userId && upd.email) {
    const { data } = await admin.from("profiles").select("id").eq("email", upd.email).maybeSingle();
    userId = data?.id ?? null;
  }
  if (!userId) return NextResponse.json({ ignored: "unknown user" });

  if (upd.providerRef) {
    await admin.from("subscriptions").upsert(
      {
        user_id: userId,
        provider: "paystack",
        plan: upd.plan ?? "free",
        status: upd.status,
        current_period_end: upd.currentPeriodEnd,
        provider_ref: upd.providerRef,
        provider_customer: upd.customerCode,
        email_token: upd.emailToken,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "provider,provider_ref" },
    );
  }
  const newPlan = upd.grantsPlan ? (upd.plan ?? null) : "free";
  if (newPlan) {
    const { data: prof } = await admin.from("profiles").select("daily_post_cap").eq("id", userId).single();
    await admin.from("profiles").update({ plan: newPlan, daily_post_cap: Math.min(prof?.daily_post_cap ?? 1, basePlan(newPlan).maxDailyPosts) }).eq("id", userId);
    await admin.from("audit_log").insert({ user_id: userId, actor: "system", action: "billing." + evt.event, target: upd.providerRef, detail: { plan: newPlan, status: upd.status } });
  }
  return NextResponse.json({ ok: true });
}
