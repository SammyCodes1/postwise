import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient, type ServerSupabase } from "./supabase/server";
import type { Profile } from "./types";

export type AppSession =
  | { mode: "preview"; supabase: null; user: null; profile: null }
  | { mode: "live"; supabase: ServerSupabase; user: { id: string; email?: string }; profile: Profile };

/** For dashboard pages: preview mode when Supabase isn't configured, else require login. */
export async function getAppSession(): Promise<AppSession> {
  await connection(); // always render per request (session-dependent)
  const supabase = await createClient();
  if (!supabase) return { mode: "preview", supabase: null, user: null, profile: null };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (!profile) redirect("/login?error=profile");
  return { mode: "live", supabase, user: { id: user.id, email: user.email }, profile: profile as Profile };
}

/** For server actions/routes: throws if not signed in. */
export async function requireUser() {
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured yet.");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in again.");
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (!profile) throw new Error("Profile not found.");
  return { supabase, user, profile: profile as Profile };
}
