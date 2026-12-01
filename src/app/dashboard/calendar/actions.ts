"use server";
import { revalidatePath } from "next/cache";
import { dayHasRoom, dayKey, type CalItem } from "@/lib/calendar";
import { checkLimit, planOf } from "@/lib/plans";
import { requireUser } from "@/lib/session";
import { formatInTz, wallClockToUtc } from "@/lib/time";
import { getUsage } from "@/lib/usage";

export type MoveResult = { ok: true; message: string; previous: string | null } | { ok: false; message: string };

/**
 * Drag-to-schedule: give an already-approved post a new time, or schedule an approved one.
 * Never approves anything; the DB trigger still rejects scheduling a draft that isn't approved/scheduled.
 */
export async function moveScheduledAction(id: string, when: string): Promise<MoveResult> {
  try {
    const { supabase, profile } = await requireUser();
    if (profile.paused) return { ok: false, message: "Publishing is paused. Resume it in Settings first." };
    const plan = planOf(profile.plan);
    if (!plan.apiPublishing) return { ok: false, message: "Scheduling is on paid plans. You can still copy and post yourself." };
    const lim = checkLimit(profile.plan, "api_publish", { ...(await getUsage(supabase, profile)), publishedToday: 0 }, profile.daily_post_cap);
    if (!lim.ok) return { ok: false, message: lim.reason };
    const { count } = await supabase.from("linkedin_connections").select("id", { count: "exact", head: true }).eq("user_id", profile.id).eq("status", "active");
    if (!count) return { ok: false, message: "Connect LinkedIn in Settings before scheduling." };

    const { data: d } = await supabase.from("drafts").select("id, status, scheduled_for").eq("id", id).single();
    if (!d) return { ok: false, message: "Draft not found." };
    if (d.status !== "approved" && d.status !== "scheduled") return { ok: false, message: "Only posts you approved can be scheduled." };

    const at = wallClockToUtc(when, profile.timezone);
    if (at.getTime() < Date.now() + 60_000) return { ok: false, message: "Pick a time at least a minute from now." };

    const tz = profile.timezone;
    const { start, end } = { start: new Date(at.getTime() - 2 * 86_400_000).toISOString(), end: new Date(at.getTime() + 2 * 86_400_000).toISOString() };
    const [sch, pubs] = await Promise.all([
      supabase.from("drafts").select("id, scheduled_for").eq("user_id", profile.id).eq("status", "scheduled").gte("scheduled_for", start).lt("scheduled_for", end),
      supabase.from("publications").select("id, published_at, published_via").eq("user_id", profile.id).is("error", null).gte("published_at", start).lt("published_at", end),
    ]);
    const items: CalItem[] = [
      ...(sch.data ?? []).map((r) => ({ id: r.id, when: r.scheduled_for as string, hook: "", kind: "scheduled" as const })),
      ...(pubs.data ?? []).map((r) => ({ id: r.id, when: r.published_at as string, hook: "", kind: "published" as const, via: r.published_via as string })),
    ];
    const cap = Math.min(profile.daily_post_cap, plan.maxDailyPosts);
    const room = dayHasRoom(items, dayKey(at, tz), tz, cap, id);
    if (!room.ok) return { ok: false, message: `That day already has ${room.used} post${room.used === 1 ? "" : "s"} (your daily cap is ${cap}).` };

    const { error } = await supabase.from("drafts").update({ status: "scheduled", scheduled_for: at.toISOString() }).eq("id", id);
    if (error) return { ok: false, message: error.message.replace(/^.*?: /, "") };
    revalidatePath("/dashboard/calendar");
    revalidatePath("/dashboard");
    return { ok: true, message: `Scheduled for ${formatInTz(at, tz, { dateStyle: "medium", timeStyle: "short" })} (${tz}).`, previous: d.status === "scheduled" ? (d.scheduled_for as string) : null };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}

/** Undo a move: back to the previous time, or back to "approved, not scheduled". */
export async function undoMoveAction(id: string, previous: string | null): Promise<MoveResult> {
  try {
    const { supabase, profile } = await requireUser();
    if (previous && new Date(previous).getTime() > Date.now() + 60_000) {
      const { error } = await supabase.from("drafts").update({ status: "scheduled", scheduled_for: previous }).eq("id", id);
      if (error) return { ok: false, message: error.message.replace(/^.*?: /, "") };
    } else {
      const { error } = await supabase.from("drafts").update({ status: "approved" }).eq("id", id);
      if (error) return { ok: false, message: error.message.replace(/^.*?: /, "") };
    }
    revalidatePath("/dashboard/calendar");
    return { ok: true, message: previous ? `Moved back (${profile.timezone}).` : "Unscheduled. It stays approved.", previous: null };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}
