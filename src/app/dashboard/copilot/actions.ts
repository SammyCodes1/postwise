"use server";
import { runAndRedirect, str } from "@/lib/flash";
import { labelNeedsCaution, LABEL_HELP } from "@/lib/copilot";
import { assistComment, draftOutreach } from "@/lib/services/copilot";
import { requireUser } from "@/lib/session";
import { parseList } from "@/lib/text";

const P = "/dashboard/copilot";

export async function commentAssistAction(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase, profile } = await requireUser();
    const comment = str(fd, "comment");
    if (comment.length < 2) throw new Error("Paste the comment first.");
    const url = str(fd, "url");
    if (url && !/^https:\/\/(www\.)?linkedin\.com\//.test(url)) throw new Error("Comment link must be a linkedin.com URL.");
    const r = await assistComment(supabase, profile, { comment, url, publicationId: str(fd, "publication_id") || undefined });
    return `${LABEL_HELP[r.label]}${labelNeedsCaution(r.label) ? " (flagged)" : ""}${r.note ? ` ${r.note}` : ""}`;
  });
}

export async function setReply(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase } = await requireUser();
    const status = str(fd, "status");
    if (!["replied", "dismissed"].includes(status)) throw new Error("Bad status");
    const { error } = await supabase.from("comment_assists").update({ status, chosen_reply: str(fd, "reply") || null }).eq("id", str(fd, "id"));
    if (error) throw new Error(error.message);
    return status === "replied" ? "Marked as replied." : "Dismissed.";
  });
}

export async function outreachAction(fd: FormData) {
  await runAndRedirect(`${P}#outreach`, async () => {
    const { supabase, profile } = await requireUser();
    const text = str(fd, "post_text");
    if (text.length < 20) throw new Error("Paste the post you want to comment on.");
    await draftOutreach(supabase, profile, { postText: text, targetId: str(fd, "target_id") || undefined });
    return "3 comment options drafted. Copy one and post it yourself on LinkedIn.";
  });
}

export async function addTarget(fd: FormData) {
  await runAndRedirect(`${P}#people`, async () => {
    const { supabase, user } = await requireUser();
    const name = str(fd, "name");
    if (!name) throw new Error("Name is required.");
    const url = str(fd, "profile_url");
    if (url && !/^https:\/\/(www\.)?linkedin\.com\//.test(url)) throw new Error("Profile link must be a linkedin.com URL.");
    const { error } = await supabase.from("engage_targets").insert({ user_id: user.id, name: name.slice(0, 120), profile_url: url || null, why: str(fd, "why").slice(0, 300) || null, topics: parseList(str(fd, "topics")).slice(0, 10) });
    if (error) throw new Error(error.message);
    return `Added ${name}.`;
  });
}

export async function deleteTarget(fd: FormData) {
  await runAndRedirect(`${P}#people`, async () => {
    const { supabase } = await requireUser();
    await supabase.from("engage_targets").delete().eq("id", str(fd, "id"));
    return "Removed.";
  });
}
