"use server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";

export async function giveConsent(formData: FormData) {
  if (formData.get("agree") !== "on") redirect("/dashboard/onboarding?error=Please%20tick%20the%20box%20to%20continue.");
  const { supabase, user } = await requireUser();
  await supabase.from("profiles").update({ consented_at: new Date().toISOString() }).eq("id", user.id);
  await supabase.from("audit_log").insert({ user_id: user.id, actor: "user", action: "consent.given", target: "terms+privacy" });
  redirect("/dashboard/voice?ok=Welcome!%20Start%20by%20teaching%20Postwise%20your%20voice.");
}
