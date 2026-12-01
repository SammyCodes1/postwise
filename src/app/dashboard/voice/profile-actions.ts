"use server";
import { revalidatePath } from "next/cache";
import { runAndRedirect, safeNext, str } from "@/lib/flash";
import { MAX_EXPORT_BYTES, parseLinkedInExport } from "@/lib/linkedin/export";
import { getLinkedInProfile, saveLinkedInProfile } from "@/lib/services/profile";
import { requireUser } from "@/lib/session";
import { parseList, splitSamplePosts } from "@/lib/text";

const back = (fd: FormData) => `${safeNext(str(fd, "back"), "/dashboard/voice")}#linkedin-profile`;

function summary(r: Awaited<ReturnType<typeof saveLinkedInProfile>>, prefix: string) {
  const parts = [prefix];
  if (r.topics.length) parts.push(`Topics (${r.topicsSource === "llm" ? "AI" : r.topicsSource === "manual" ? "yours" : "keywords"}): ${r.topics.slice(0, 5).join(", ")}.`);
  if (r.seededSamples) parts.push(`Added ${r.seededSamples} posts as voice samples.`);
  if (r.rechecked) parts.push(`Re-checked ${r.rechecked} open draft${r.rechecked === 1 ? "" : "s"}.`);
  return parts.join(" ");
}

/** Upload the user's own LinkedIn data export (.zip) or Profile.csv / Shares.csv. */
export async function importLinkedInExport(fd: FormData) {
  await runAndRedirect(back(fd), async () => {
    const { supabase, user, profile } = await requireUser();
    const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length === 0) throw new Error("Choose your LinkedIn export .zip or Profile.csv / Shares.csv.");
    if (files.reduce((n, f) => n + f.size, 0) > MAX_EXPORT_BYTES) throw new Error("Files are larger than 5 MB in total. Upload just Profile.csv and Shares.csv.");
    const parsed = parseLinkedInExport(await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))));
    // Keep fields the export didn't include (e.g. only Shares.csv uploaded)
    const existing = await getLinkedInProfile(supabase, user.id);
    const r = await saveLinkedInProfile(supabase, profile, {
      headline: parsed.headline ?? existing?.headline ?? null,
      about: parsed.about ?? existing?.about ?? null,
      recent_posts: parsed.posts.length ? parsed.posts : (existing?.recent_posts ?? []),
      topics: existing?.topics_source === "manual" ? existing.topics : undefined,
      import_source: "export",
    });
    revalidatePath("/dashboard", "layout");
    return summary(r, `Imported ${parsed.found.join(" + ")}: ${parsed.headline ? "headline, " : ""}${parsed.about ? "About, " : ""}${parsed.posts.length} posts.`);
  });
}

/** Paste headline, About and recent posts by hand (and optionally your own topic list). */
export async function saveLinkedInProfileManual(fd: FormData) {
  await runAndRedirect(back(fd), async () => {
    const { supabase, profile } = await requireUser();
    const topics = parseList(str(fd, "topics"));
    const r = await saveLinkedInProfile(supabase, profile, {
      headline: str(fd, "headline"),
      about: str(fd, "about"),
      recent_posts: splitSamplePosts(str(fd, "posts")),
      topics: topics.length ? topics : undefined,
      import_source: "manual",
    });
    revalidatePath("/dashboard", "layout");
    return summary(r, "LinkedIn profile saved.");
  });
}
