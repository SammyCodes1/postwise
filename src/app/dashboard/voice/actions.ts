"use server";
import { revalidatePath } from "next/cache";
import { runAndRedirect, str } from "@/lib/flash";
import { buildStyleCard } from "@/lib/services/voice";
import { requireUser } from "@/lib/session";
import { parseList, splitSamplePosts } from "@/lib/text";

const P = "/dashboard/voice";

export async function saveVoice(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase, user, profile } = await requireUser();
    const samples = splitSamplePosts(str(fd, "samples")).slice(0, 20);
    const clamp = (k: string) => Math.max(0, Math.min(10, Number(fd.get(k) ?? 5) || 5));
    const emoji = str(fd, "emoji_policy");
    const row = {
      user_id: user.id,
      sample_posts: samples,
      tone: { casual: clamp("tone_casual"), playful: clamp("tone_playful"), detailed: clamp("tone_detailed") },
      audience: str(fd, "audience").slice(0, 300) || null,
      do_words: parseList(str(fd, "do_words")).slice(0, 50),
      dont_words: parseList(str(fd, "dont_words")).slice(0, 50),
      emoji_policy: ["none", "light", "heavy"].includes(emoji) ? emoji : "light",
      cta_style: str(fd, "cta_style").slice(0, 200) || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("voice_profiles").upsert(row, { onConflict: "user_id" });
    if (error) throw new Error(error.message);
    const card = await buildStyleCard(supabase, profile);
    revalidatePath(P);
    return `Saved ${samples.length} sample post${samples.length === 1 ? "" : "s"}. Style card ${card.source === "llm" ? "written by AI" : "built offline"}.`;
  });
}

export async function addPillar(fd: FormData) {
  await runAndRedirect(`${P}#pillars`, async () => {
    const { supabase, user } = await requireUser();
    const name = str(fd, "name").slice(0, 60);
    if (!name) throw new Error("Give the pillar a name.");
    const weight = Math.max(1, Math.min(10, Number(fd.get("weight") ?? 1) || 1));
    const { error } = await supabase.from("pillars").insert({ user_id: user.id, name, description: str(fd, "description").slice(0, 300) || null, weight });
    if (error) throw new Error(error.message);
    return `Added pillar "${name}".`;
  });
}

export async function updatePillar(fd: FormData) {
  await runAndRedirect(`${P}#pillars`, async () => {
    const { supabase } = await requireUser();
    const id = str(fd, "id");
    const weight = Math.max(1, Math.min(10, Number(fd.get("weight") ?? 1) || 1));
    const { error } = await supabase.from("pillars").update({ weight, active: fd.get("active") === "on" }).eq("id", id);
    if (error) throw new Error(error.message);
    return "Pillar updated.";
  });
}

export async function deletePillar(fd: FormData) {
  await runAndRedirect(`${P}#pillars`, async () => {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("pillars").delete().eq("id", str(fd, "id"));
    if (error) throw new Error(error.message);
    return "Pillar removed.";
  });
}
