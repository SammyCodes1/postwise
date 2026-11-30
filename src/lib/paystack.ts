import { createHmac } from "node:crypto";
import { safeEqual } from "./crypto";
import type { PlanId } from "./plans";

// Paystack subscriptions (plan §2, §3.1 #13). Official REST API only.
const BASE = "https://api.paystack.co";

export function verifyPaystackSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  return safeEqual(expected, signature);
}

export async function initializeSubscription(
  opts: { secret: string; email: string; planCode: string; callbackUrl: string; userId: string; plan: PlanId },
  fetchImpl: typeof fetch = fetch,
): Promise<{ authorization_url: string; reference: string }> {
  const res = await fetchImpl(`${BASE}/transaction/initialize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${opts.secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: opts.email,
      // amount is required by the API but Paystack uses the plan's amount when `plan` is set
      amount: 100,
      plan: opts.planCode,
      callback_url: opts.callbackUrl,
      metadata: { user_id: opts.userId, plan: opts.plan },
    }),
  });
  const data = (await res.json()) as { status: boolean; message: string; data?: { authorization_url: string; reference: string } };
  if (!res.ok || !data.status || !data.data) throw new Error(`Paystack: ${data.message || res.status}`);
  return data.data;
}

export async function getManageLink(secret: string, subscriptionCode: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const res = await fetchImpl(`${BASE}/subscription/${encodeURIComponent(subscriptionCode)}/manage/link`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { data?: { link?: string } };
  return data.data?.link ?? null;
}

export type PaystackEvent = { event: string; data: Record<string, unknown> };

export type SubscriptionUpdate = {
  userId: string | null;
  email: string | null;
  plan: PlanId | null;
  status: "active" | "non-renewing" | "cancelled" | "attention";
  providerRef: string | null;
  customerCode: string | null;
  emailToken: string | null;
  currentPeriodEnd: string | null;
  grantsPlan: boolean;
};

function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}

/** Map a webhook event to a subscription change (pure; tested). */
export function mapPaystackEvent(evt: PaystackEvent, planCodes: { creator: string; pro: string }): SubscriptionUpdate | null {
  const d = evt.data ?? {};
  const planObj = (d.plan ?? {}) as Record<string, unknown>;
  const customer = (d.customer ?? {}) as Record<string, unknown>;
  const meta = (d.metadata ?? {}) as Record<string, unknown>;
  const code = str(planObj.plan_code);
  const plan: PlanId | null = code === planCodes.pro && code ? "pro" : code === planCodes.creator && code ? "creator" : (str(meta.plan) as PlanId | null);
  const base = {
    userId: str(meta.user_id),
    email: str(customer.email),
    plan,
    customerCode: str(customer.customer_code),
    emailToken: str(d.email_token),
    currentPeriodEnd: str(d.next_payment_date),
  };
  switch (evt.event) {
    case "subscription.create":
      return { ...base, status: "active", providerRef: str(d.subscription_code), grantsPlan: true };
    case "charge.success":
      if (!plan) return null;
      return { ...base, status: "active", providerRef: str((d.subscription as Record<string, unknown> | undefined)?.subscription_code) ?? str(d.reference), grantsPlan: true };
    case "subscription.not_renew":
      return { ...base, status: "non-renewing", providerRef: str(d.subscription_code), grantsPlan: true };
    case "subscription.disable":
      return { ...base, status: "cancelled", providerRef: str(d.subscription_code), grantsPlan: false };
    case "invoice.payment_failed":
      return { ...base, status: "attention", providerRef: str((d.subscription as Record<string, unknown> | undefined)?.subscription_code), grantsPlan: true };
    default:
      return null;
  }
}
