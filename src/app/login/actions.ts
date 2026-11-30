"use server";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { safeNext, str } from "@/lib/flash";
import { createClient } from "@/lib/supabase/server";

function back(msg: string, kind: "error" | "ok" = "error"): never {
  redirect(`/login?${kind}=${encodeURIComponent(msg)}`);
}

export async function signInWithLinkedIn(formData: FormData) {
  const supabase = await createClient();
  if (!supabase) back("Sign-in isn't configured yet (Supabase keys missing).");
  const next = safeNext(str(formData, "next"));
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "linkedin_oidc",
    options: { redirectTo: `${env.appUrl()}/auth/callback?next=${encodeURIComponent(next)}`, scopes: "openid profile email" },
  });
  if (error || !data.url) back(error?.message ?? "Could not start LinkedIn sign-in.");
  redirect(data.url);
}

export async function signInWithEmail(formData: FormData) {
  const supabase = await createClient();
  if (!supabase) back("Sign-in isn't configured yet (Supabase keys missing).");
  const email = str(formData, "email").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) back("Enter a valid email address.");
  if (formData.get("agree") !== "on") back("Please accept the Terms and Privacy Policy.");
  const next = safeNext(str(formData, "next"));
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${env.appUrl()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error) back(error.message);
  back("Check your inbox for a sign-in link.", "ok");
}
